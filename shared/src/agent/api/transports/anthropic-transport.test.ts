import { describe, expect, it } from "vitest";

import type { ChatReply } from "@/shared/src/agent-contract.ts";
import { EFFORTS } from "@/shared/src/agent-contract.ts";
import type { ApiConfig } from "@/shared/src/agent/api/api-types.ts";
import { baseUrl, requireApiProvider } from "@/shared/src/agent/api/api-types.ts";
import type { Canned, FakeServer } from "@/shared/src/agent/api/fake-server.ts";
import { closedBaseUrl, testKey, testModel, withServer } from "@/shared/src/agent/api/fake-server.ts";

import { createAnthropicTransport } from "./anthropic-transport.ts";
import { anthropicRequestBody, anthropicRequestProblem, thinkingBudget } from "./anthropic-wire.ts";

const KEY = "sk-ant-secret-123";
const MESSAGES = "/v1/messages";

function configFor({ server, overrides = {} }: { server: FakeServer; overrides?: Partial<ApiConfig> }) {
  return {
    provider: requireApiProvider("anthropic-api"),
    baseUrl: baseUrl(server.origin),
    key: testKey(KEY),
    model: undefined,
    effort: undefined,
    ...overrides
  } satisfies ApiConfig;
}

function failureOf(reply: ChatReply) {
  if (reply.type !== "failed") {
    throw new Error("Expected a failure");
  }

  return reply.message;
}

async function failure(canned: Canned) {
  return withServer({
    replies: {
      [MESSAGES]: canned
    },
    body: async server =>
      failureOf(
        await createAnthropicTransport(configFor({ server })).ask({
          prompt: "hi",
          signal: new AbortController().signal
        })
      )
  });
}

function parsedBody(text: string | undefined) {
  const body: Record<string, unknown> = JSON.parse(text ?? "{}");
  return body;
}

describe("the Anthropic transport", () => {
  it("joins only the text blocks and sends key, version and path", async () => {
    const body = {
      content: [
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
      ]
    };
    await withServer({
      replies: {
        [MESSAGES]: {
          status: 200,
          body: JSON.stringify(body)
        }
      },
      async body(server) {
        const reply = await createAnthropicTransport(configFor({ server })).ask({
          prompt: "question",
          signal: new AbortController().signal
        });
        expect(reply).toEqual({
          type: "answered",
          text: "Hello world",
          conversation: undefined
        });
        const seen = server.seen[0];
        expect(seen?.headers["x-api-key"]).toBe(KEY);
        expect(seen?.headers["anthropic-version"]).toBe("2023-06-01");
        expect(seen?.path).toBe(MESSAGES);
        const sent = parsedBody(seen?.body);
        expect(sent["model"]).toBe("claude-sonnet-5-5");
        expect(sent).not.toHaveProperty("thinking");
        expect(sent["messages"]).toEqual([
          {
            role: "user",
            content: "question"
          }
        ]);
      }
    });
  });

  it("turns effort into a thinking budget below max tokens", async () => {
    const ok = {
      status: 200,
      body: '{"content":[{"type":"text","text":"ok"}]}'
    };
    await withServer({
      replies: {
        [MESSAGES]: ok
      },
      async body(server) {
        const expected = [
          ["low", 2048],
          ["medium", 8192],
          ["high", 16384],
          ["max", 32000]
        ] as const;
        for (const [effort, budget] of expected) {
          const config = configFor({
            server,
            overrides: {
              effort,
              model: testModel("claude-opus")
            }
          });
          await createAnthropicTransport(config).ask({
            prompt: "q",
            signal: new AbortController().signal
          });
          const sent = parsedBody(server.seen.at(-1)?.body);
          expect(sent["thinking"]).toEqual({
            type: "enabled",
            budget_tokens: budget
          });
          expect(Number(sent["max_tokens"])).toBeGreaterThan(budget);
          expect(sent["model"]).toBe("claude-opus");
        }
      }
    });
    expect(thinkingBudget(undefined)).toBeUndefined();
  });

  it("never echoes the key on a bad key status", async () => {
    for (const status of [401, 403]) {
      const message = await failure({
        status,
        body: `{"error":{"message":"invalid key ${KEY}"}}`
      });
      expect(message).toContain("API key");
      expect(message).not.toContain(KEY);
    }
  });

  it("names rate limit and overload", async () => {
    expect(
      await failure({
        status: 429,
        body: "{}"
      })
    ).toContain("rate limit");
    expect(
      await failure({
        status: 529,
        body: "{}"
      })
    ).toContain("overloaded");
  });

  it("carries other error messages with the key scrubbed", async () => {
    const message = await failure({
      status: 400,
      body: `{"error":{"message":"bad model, key ${KEY}"}}`
    });
    expect(message).toContain("bad model");
    expect(message).not.toContain(KEY);
    expect(
      await failure({
        status: 503,
        body: "not json"
      })
    ).toContain("503");
  });

  it("fails fast on an invalid request without sending it", async () => {
    await withServer({
      replies: {},
      async body(server) {
        const reply = await createAnthropicTransport(configFor({ server })).ask({
          prompt: "",
          signal: new AbortController().signal
        });
        expect(failureOf(reply)).toContain("invalid");
        expect(server.seen).toEqual([]);
      }
    });
  });

  it("needs a key", async () => {
    await withServer({
      replies: {},
      async body(server) {
        const reply = await createAnthropicTransport(
          configFor({
            server,
            overrides: {
              key: undefined
            }
          })
        ).ask({
          prompt: "q",
          signal: new AbortController().signal
        });
        expect(failureOf(reply)).toContain("needs an API key");
      }
    });
  });

  it("satisfies the request schema for built bodies and names bad ones", () => {
    for (const effort of EFFORTS) {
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
    expect(
      anthropicRequestProblem(
        anthropicRequestBody({
          model: undefined,
          effort: undefined,
          prompt: "q"
        })
      )
    ).toBeUndefined();
    const small = {
      model: "m",
      max_tokens: 1024,
      thinking: {
        type: "enabled",
        budget_tokens: 1024
      },
      messages: [
        {
          role: "user",
          content: "q"
        }
      ]
    } as const;
    expect(anthropicRequestProblem(small)).toContain("below");
    const tiny = {
      ...small,
      thinking: {
        type: "enabled",
        budget_tokens: 10
      }
    } as const;
    expect(anthropicRequestProblem(tiny)).toContain("budget_tokens");
  });

  it("fails on a reply of the wrong shape", async () => {
    expect(
      await failure({
        status: 200,
        body: '{"nope":1}'
      })
    ).toContain("unexpected");
  });

  it("fails on an unreachable server without the key", async () => {
    const config: ApiConfig = {
      provider: requireApiProvider("anthropic-api"),
      baseUrl: await closedBaseUrl(),
      key: testKey(KEY),
      model: undefined,
      effort: undefined
    };
    const message = failureOf(
      await createAnthropicTransport(config).ask({
        prompt: "q",
        signal: new AbortController().signal
      })
    );
    expect(message).toContain("Could not reach");
    expect(message).not.toContain(KEY);
  });

  it("reports a cancelled request", async () => {
    await withServer({
      replies: {
        [MESSAGES]: {
          status: 200,
          body: "{}"
        }
      },
      async body(server) {
        const controller = new AbortController();
        controller.abort();
        const reply = await createAnthropicTransport(configFor({ server })).ask({
          prompt: "q",
          signal: controller.signal
        });
        expect(failureOf(reply)).toContain("cancelled");
      }
    });
  });
});
