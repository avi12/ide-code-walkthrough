import { describe, expect, it } from "vitest";

import type { ChatTransport } from "@/shared/src/agent-contract.ts";
import type { ChatReply } from "@/shared/src/agent-contract.ts";
import type { ApiConfig, ApiProviderId } from "@/shared/src/agent/api/api-types.ts";
import { requireApiProvider } from "@/shared/src/agent/api/api-types.ts";
import { createModelDiscovery } from "@/shared/src/agent/api/discovery/model-discovery.ts";
import type { Canned, FakeServer } from "@/shared/src/agent/api/fake-server.ts";
import { closedBaseUrl, testKey, testModel, withServer } from "@/shared/src/agent/api/fake-server.ts";

import { createOpenAiTransport } from "./openai-compatible-transport.ts";
import { openAiChatBody, openAiChatBodyViolation } from "./openai-wire.ts";

const OK_RESPONSE: Canned = {
  status: 200,
  body: '{"choices":[{"message":{"role":"assistant","content":"hello"}}]}'
};
const CHAT = "/v1/chat/completions";
const SECRET = "sk-secret";

interface Setup {
  readonly provider?: ApiProviderId;
  readonly key?: string;
  readonly model?: string | null;
  readonly effort?: ApiConfig["effort"];
}

function transport({ server, setup = {} }: { server: FakeServer; setup?: Setup }) {
  const config: ApiConfig = {
    provider: requireApiProvider(setup.provider ?? "openai-compatible"),
    baseUrl: server.baseUrl,
    key: setup.key === undefined ? undefined : testKey(setup.key),
    model: setup.model === null ? undefined : testModel(setup.model ?? "m1"),
    effort: setup.effort
  };
  return createOpenAiTransport({
    config,
    discovery: createModelDiscovery()
  });
}

function ask({ target, prompt = "x" }: { target: ChatTransport; prompt?: string }) {
  return target.ask({
    prompt,
    signal: new AbortController().signal
  });
}

function failureOf(reply: ChatReply) {
  if (reply.type !== "failed") {
    throw new Error("Expected a failure");
  }

  return reply.message;
}

function sentBody({ server, index = 0 }: { server: FakeServer; index?: number }) {
  const body: Record<string, unknown> = JSON.parse(server.seen[index]?.body ?? "{}");
  return body;
}

describe("the OpenAI-compatible transport", () => {
  it("answers with the first choice's text and sends model and message", async () => {
    await withServer({
      replies: {
        [CHAT]: OK_RESPONSE
      },
      async body(server) {
        expect(
          await ask({
            target: transport({ server }),
            prompt: "hi"
          })
        ).toEqual({
          type: "answered",
          text: "hello",
          conversation: undefined
        });
        const body = sentBody({ server });
        expect(body["model"]).toBe("m1");
        expect(body["messages"]).toEqual([
          {
            role: "user",
            content: "hi"
          }
        ]);
      }
    });
  });

  it("sends a key as a bearer token and no key sends no header", async () => {
    await withServer({
      replies: {
        [CHAT]: OK_RESPONSE
      },
      async body(server) {
        await ask({ target: transport({ server }) });
        await ask({
          target: transport({
            server,
            setup: {
              key: SECRET
            }
          })
        });
        expect(server.seen[0]?.headers["authorization"]).toBeUndefined();
        expect(server.seen[1]?.headers["authorization"]).toBe(`Bearer ${SECRET}`);
      }
    });
  });

  it("sends reasoning effort only to OpenAI", async () => {
    await withServer({
      replies: {
        [CHAT]: OK_RESPONSE
      },
      async body(server) {
        await ask({
          target: transport({
            server,
            setup: {
              provider: "openai-api",
              key: "k",
              effort: "high"
            }
          })
        });
        await ask({
          target: transport({
            server,
            setup: {
              provider: "ollama",
              effort: "high"
            }
          })
        });
        await ask({
          target: transport({
            server,
            setup: {
              provider: "openai-api",
              key: "k"
            }
          })
        });
        expect(
          sentBody({
            server,
            index: 0
          })["reasoning_effort"]
        ).toBe("high");
        expect(
          sentBody({
            server,
            index: 1
          })
        ).not.toHaveProperty("reasoning_effort");
        expect(
          sentBody({
            server,
            index: 2
          })
        ).not.toHaveProperty("reasoning_effort");
      }
    });
  });

  it("turns error statuses into human messages that never include the key", async () => {
    const echoing = '{"error":{"message":"Incorrect API key provided: sk-secret"}}';
    await withServer({
      replies: {
        [CHAT]: {
          status: 401,
          body: echoing
        }
      },
      async body(server) {
        const message = failureOf(
          await ask({
            target: transport({
              server,
              setup: {
                key: SECRET
              }
            })
          })
        );
        expect(message).toContain("401");
        expect(message).not.toContain(SECRET);
      }
    });
    await withServer({
      replies: {
        [CHAT]: {
          status: 404,
          body: "{}"
        }
      },
      async body(server) {
        expect(failureOf(await ask({ target: transport({ server }) }))).toContain('no model "m1"');
      }
    });
    await withServer({
      replies: {
        [CHAT]: {
          status: 429,
          body: "{}"
        }
      },
      async body(server) {
        expect(failureOf(await ask({ target: transport({ server }) }))).toContain("429");
      }
    });
    const detail = {
      status: 500,
      body: '{"error":{"message":"boom with sk-secret"}}'
    };
    await withServer({
      replies: {
        [CHAT]: detail
      },
      async body(server) {
        const message = failureOf(
          await ask({
            target: transport({
              server,
              setup: {
                key: SECRET
              }
            })
          })
        );
        expect(message).toContain("boom");
        expect(message).not.toContain(SECRET);
      }
    });
  });

  it("fails fast on a request body that breaks its schema and never sends it", async () => {
    await withServer({
      replies: {
        [CHAT]: OK_RESPONSE
      },
      async body(server) {
        const config: ApiConfig = {
          provider: requireApiProvider("ollama"),
          baseUrl: server.baseUrl,
          key: undefined,
          model: testModel("m"),
          effort: undefined
        };
        const bad = createOpenAiTransport({
          config,
          buildBody: () => ({
            model: "m",
            extra: 1
          })
        });
        expect(failureOf(await ask({ target: bad }))).toContain("bad request body");
        expect(server.seen).toEqual([]);
      }
    });
  });

  it("builds bodies that satisfy the request schema", () => {
    const body = openAiChatBody({
      model: testModel("m"),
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

  it("fails on a malformed success body", async () => {
    await withServer({
      replies: {
        [CHAT]: {
          status: 200,
          body: '{"choices":[]}'
        }
      },
      async body(server) {
        expect(failureOf(await ask({ target: transport({ server }) }))).toContain("unexpected reply");
      }
    });
  });

  it("tells to start the server when a local port is closed", async () => {
    const config: ApiConfig = {
      provider: requireApiProvider("ollama"),
      baseUrl: await closedBaseUrl(),
      key: undefined,
      model: testModel("m"),
      effort: undefined
    };
    const message = failureOf(
      await ask({
        target: createOpenAiTransport({
          config,
          discovery: createModelDiscovery()
        })
      })
    );
    expect(message).toContain("Start Ollama");
  });

  it("uses the first model the server lists, or asks to pick one", async () => {
    const models = {
      status: 200,
      body: '{"data":[{"id":"first"},{"id":"second"}]}'
    };
    await withServer({
      replies: {
        [CHAT]: OK_RESPONSE,
        "/v1/models": models
      },
      async body(server) {
        await ask({
          target: transport({
            server,
            setup: {
              model: null
            }
          })
        });
        expect(
          sentBody({
            server,
            index: server.seen.length - 1
          })["model"]
        ).toBe("first");
      }
    });
    await withServer({
      replies: {
        [CHAT]: OK_RESPONSE
      },
      async body(server) {
        expect(
          failureOf(
            await ask({
              target: transport({
                server,
                setup: {
                  model: null
                }
              })
            })
          )
        ).toContain("Pick a model");
      }
    });
  });

  it("uses OpenAI's default model when none is chosen", async () => {
    await withServer({
      replies: {
        [CHAT]: OK_RESPONSE
      },
      async body(server) {
        await ask({
          target: transport({
            server,
            setup: {
              provider: "openai-api",
              key: "k",
              model: null
            }
          })
        });
        expect(sentBody({ server })["model"]).toBe(requireApiProvider("openai-api").defaultModel);
      }
    });
  });
});
