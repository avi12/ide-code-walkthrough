import { describe, expect, it } from "vitest";

import type { ApiConfig, ApiKey, ApiProviderId } from "@/shared/src/agent/api/api-types.ts";
import { requireApiProvider } from "@/shared/src/agent/api/api-types.ts";
import { createModelDiscovery } from "@/shared/src/agent/api/discovery/model-discovery.ts";
import { closedBaseUrl, startFakeServer } from "@/shared/src/agent/api/fake-server.ts";
import type { Canned } from "@/shared/src/agent/api/fake-server.ts";
import { brand } from "@/shared/src/brand.ts";
import type { ModelId } from "@/shared/src/model.ts";

import { createOpenAiTransport } from "./openai-compatible-transport.ts";
import { openAiChatBody, openAiChatBodyViolation } from "./openai-wire.ts";

const OK_RESPONSE: Canned = {
  status: 200,
  body: '{"choices":[{"message":{"role":"assistant","content":"hello"}}]}'
};
const SECRET = "sk-secret";
const KEY = brand<ApiKey>(SECRET);

/** Asks `provider` at a server that answers a chat with `canned`; tells the reply and the last request it saw. */
async function ask({
  provider = "openai-compatible",
  canned = OK_RESPONSE,
  models,
  config
}: {
  provider?: ApiProviderId;
  canned?: Canned;
  /** What the server lists; absent leaves it without a list. */
  models?: Canned;
  config?: Partial<ApiConfig>;
}) {
  await using server = await startFakeServer({
    "/v1/chat/completions": canned,
    ...(models === undefined ? {} : { "/v1/models": models })
  });
  const transport = createOpenAiTransport({
    config: {
      provider: requireApiProvider(provider),
      baseUrl: server.baseUrl,
      key: undefined,
      model: brand<ModelId>("m1"),
      effort: undefined,
      ...config
    },
    discovery: createModelDiscovery()
  });
  const reply = await transport.ask({
    prompt: "hi",
    signal: new AbortController().signal
  });
  const last = server.seen.at(-1);
  const sent: Record<string, unknown> = JSON.parse(last?.body || "{}");
  return {
    reply,
    message: reply.type === "failed" ? reply.message : undefined,
    authorization: last?.headers["authorization"],
    sent
  };
}

describe("the OpenAI-compatible transport", () => {
  it("answers with the first choice's text and sends model and message, and no key where there is none", async () => {
    const { reply, sent, authorization } = await ask({});
    expect(reply).toEqual({
      type: "answered",
      text: "hello",
      conversation: undefined
    });
    expect(sent["model"]).toBe("m1");
    expect(sent["messages"]).toEqual([
      {
        role: "user",
        content: "hi"
      }
    ]);
    expect(authorization).toBeUndefined();
  });

  it("sends a key as a bearer token", async () => {
    const { authorization } = await ask({
      config: {
        key: KEY
      }
    });
    expect(authorization).toBe(`Bearer ${SECRET}`);
  });

  it.each([
    ["openai-api", "high", "high"],
    ["ollama", "high", undefined],
    ["openai-api", undefined, undefined]
  ] as const)("sends %s, asked for %s effort, a reasoning effort of %s", async (provider, effort, expected) => {
    const { sent } = await ask({
      provider,
      config: {
        effort
      }
    });
    expect(sent["reasoning_effort"]).toBe(expected);
  });

  it.each([
    [401, '{"error":{"message":"Incorrect API key provided: sk-secret"}}', "401"],
    [404, "{}", 'no model "m1"'],
    [429, "{}", "429"],
    [500, '{"error":{"message":"boom with sk-secret"}}', "boom"],
    [200, '{"choices":[]}', "unexpected reply"]
  ])("fails on a %d of %s in words, without the key", async (status, body, words) => {
    const { message } = await ask({
      canned: {
        status,
        body
      },
      config: {
        key: KEY
      }
    });
    expect(message).toContain(words);
    expect(message).not.toContain(SECRET);
  });

  it("builds bodies that satisfy the request schema", () => {
    const body = openAiChatBody({
      model: brand<ModelId>("m"),
      prompt: "hi",
      provider: requireApiProvider("openai-api"),
      effort: "high"
    });
    expect(openAiChatBodyViolation(body)).toBeUndefined();
    expect(
      openAiChatBodyViolation({
        model: "",
        messages: []
      })
    ).toBeDefined();
  });

  it("tells to start the server when a local port is closed", async () => {
    const { message } = await ask({
      provider: "ollama",
      config: {
        baseUrl: await closedBaseUrl()
      }
    });
    expect(message).toContain("Start Ollama");
  });

  it("uses the first model the server lists, or asks to pick one", async () => {
    const config = { model: undefined };
    const listed = await ask({
      config,
      models: {
        status: 200,
        body: '{"data":[{"id":"first"},{"id":"second"}]}'
      }
    });
    expect(listed.sent["model"]).toBe("first");
    expect((await ask({ config })).message).toContain("Pick a model");
  });

  it("uses OpenAI's default model when none is chosen", async () => {
    const { sent } = await ask({
      provider: "openai-api",
      config: {
        model: undefined
      }
    });
    expect(sent["model"]).toBe(requireApiProvider("openai-api").defaultModel);
  });
});
