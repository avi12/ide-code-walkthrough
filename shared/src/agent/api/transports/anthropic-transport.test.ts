import { describe, expect, it } from "vitest";

import { EFFORTS } from "@/shared/src/agent-contract.ts";
import type { ApiConfig, ApiKey } from "@/shared/src/agent/api/api-types.ts";
import { baseUrl, requireApiProvider } from "@/shared/src/agent/api/api-types.ts";
import { closedBaseUrl, startFakeServer } from "@/shared/src/agent/api/fake-server.ts";
import type { Canned } from "@/shared/src/agent/api/fake-server.ts";
import { brand } from "@/shared/src/brand.ts";
import type { ModelId } from "@/shared/src/model.ts";
import type { AnthropicMessageRequest } from "@/shared/src/walkthrough/contracts/agent-api.ts";

import { createAnthropicTransport } from "./anthropic-transport.ts";
import { anthropicRequestBody, anthropicRequestProblem } from "./anthropic-wire.ts";

const KEY = "sk-ant-secret-123";
const MESSAGES = "/v1/messages";
const ANSWERED: Canned = {
  status: 200,
  body: '{"content":[{"type":"text","text":"ok"}]}'
};

/** Asks a server that answers with `canned`; tells the reply and the requests the server saw. */
async function ask({
  canned = ANSWERED,
  config,
  prompt = "question",
  signal = new AbortController().signal
}: {
  canned?: Canned;
  config?: Partial<ApiConfig>;
  prompt?: string;
  signal?: AbortSignal;
}) {
  await using server = await startFakeServer({ [MESSAGES]: canned });
  const transport = createAnthropicTransport({
    provider: requireApiProvider("anthropic-api"),
    baseUrl: baseUrl(server.origin),
    key: brand<ApiKey>(KEY),
    model: undefined,
    effort: undefined,
    ...config
  });
  const reply = await transport.ask({
    prompt,
    signal
  });
  const sent: Record<string, unknown> = JSON.parse(server.seen[0]?.body ?? "{}");
  return {
    reply,
    message: reply.type === "failed" ? reply.message : undefined,
    seen: server.seen,
    sent
  };
}

describe("the Anthropic transport", () => {
  it("joins only the text blocks and sends key, version and path", async () => {
    const content = [
      {
        type: "thinking",
        thinking: "hmm"
      },
      {
        type: "text",
        text: "Hello "
      },
      {
        type: "text",
        text: "world"
      }
    ];
    const { reply, seen, sent } = await ask({
      canned: {
        status: 200,
        body: JSON.stringify({ content })
      }
    });
    expect(reply).toEqual({
      type: "answered",
      text: "Hello world",
      conversation: undefined
    });
    expect(seen[0]).toMatchObject({
      path: MESSAGES,
      headers: {
        "x-api-key": KEY,
        "anthropic-version": "2023-06-01"
      }
    });
    expect(sent["model"]).toBe("claude-sonnet-5-5");
    expect(sent).not.toHaveProperty("thinking");
    expect(sent["messages"]).toEqual([
      {
        role: "user",
        content: "question"
      }
    ]);
  });

  it.each([
    ["low", 2048],
    ["medium", 8192],
    ["high", 16_384],
    ["max", 32_000]
  ] as const)("turns %s effort into a thinking budget of %d, below max tokens", async (effort, budget) => {
    const { sent } = await ask({
      config: {
        effort,
        model: brand<ModelId>("claude-opus")
      }
    });
    expect(sent["thinking"]).toEqual({
      type: "enabled",
      budget_tokens: budget
    });
    expect(Number(sent["max_tokens"])).toBeGreaterThan(budget);
    expect(sent["model"]).toBe("claude-opus");
  });

  it.each([
    [401, `{"error":{"message":"invalid key ${KEY}"}}`, "API key"],
    [403, `{"error":{"message":"invalid key ${KEY}"}}`, "API key"],
    [429, "{}", "rate limit"],
    [529, "{}", "overloaded"],
    [400, `{"error":{"message":"bad model, key ${KEY}"}}`, "bad model"],
    [503, "not json", "503"],
    [200, '{"nope":1}', "unexpected"]
  ])("fails on a %d of %s in words, without the key", async (status, body, words) => {
    const { message } = await ask({
      canned: {
        status,
        body
      }
    });
    expect(message).toContain(words);
    expect(message).not.toContain(KEY);
  });

  it("fails fast on an invalid request without sending it", async () => {
    const { message, seen } = await ask({ prompt: "" });
    expect(message).toContain("invalid");
    expect(seen).toEqual([]);
  });

  it("needs a key", async () => {
    const { message } = await ask({
      config: {
        key: undefined
      }
    });
    expect(message).toContain("needs an API key");
  });

  it("satisfies the request schema for built bodies and names bad ones", () => {
    for (const effort of [...EFFORTS, undefined]) {
      expect(
        anthropicRequestProblem(
          anthropicRequestBody({
            model: undefined,
            effort,
            prompt: "q"
          })
        )
      ).toBeUndefined();
    }

    function withBudget(budget: number) {
      return {
        model: "m",
        max_tokens: 1024,
        thinking: {
          type: "enabled",
          budget_tokens: budget
        },
        messages: [
          {
            role: "user",
            content: "q"
          }
        ]
      } satisfies AnthropicMessageRequest;
    }
    expect(anthropicRequestProblem(withBudget(1024))).toContain("below");
    expect(anthropicRequestProblem(withBudget(10))).toContain("budget_tokens");
  });

  it("fails on an unreachable server without the key", async () => {
    const { message } = await ask({
      config: {
        baseUrl: await closedBaseUrl()
      }
    });
    expect(message).toContain("Could not reach");
    expect(message).not.toContain(KEY);
  });

  it("reports a cancelled request", async () => {
    const { message } = await ask({ signal: AbortSignal.abort() });
    expect(message).toContain("cancelled");
  });
});
