import { describe, expect, it } from "vitest";

import { requireApiProvider } from "./api-types.ts";
import { closedBaseUrl, testKey, testModel, withServer } from "./fake-server.ts";
import { discoverModels, ModelDiscovery } from "./model-discovery.ts";

const OPENAI_LIST = {
  status: 200,
  body: '{"data":[{"id":"a"},{"id":"b"}]}'
};
const TAGS = {
  status: 200,
  body: '{"models":[{"name":"llama3:8b"}]}'
};
const OLLAMA = requireApiProvider("ollama");
const LM_STUDIO = requireApiProvider("lm-studio");

describe("model discovery", () => {
  it("lists OpenAI-style ids and sends the key only when there is one", async () => {
    await withServer({
      replies: {
        "/v1/models": OPENAI_LIST
      },
      async body(server) {
        const found = await discoverModels({
          provider: LM_STUDIO,
          baseUrl: server.baseUrl,
          key: testKey("k")
        });
        expect(found).toEqual({
          kind: "found",
          models: [testModel("a"), testModel("b")]
        });
        expect(server.seen[0]?.headers["authorization"]).toBe("Bearer k");
      }
    });
    await withServer({
      replies: {
        "/v1/models": OPENAI_LIST
      },
      async body(server) {
        await discoverModels({
          provider: LM_STUDIO,
          baseUrl: server.baseUrl,
          key: undefined
        });
        expect(server.seen[0]?.headers["authorization"]).toBeUndefined();
      }
    });
  });

  it("falls back to Ollama's tags", async () => {
    await withServer({
      replies: {
        "/api/tags": TAGS
      },
      async body(server) {
        expect(
          await discoverModels({
            provider: OLLAMA,
            baseUrl: server.baseUrl,
            key: undefined
          })
        ).toEqual({
          kind: "found",
          models: [testModel("llama3:8b")]
        });
      }
    });
  });

  it("does not try the tags for other providers", async () => {
    await withServer({
      replies: {
        "/api/tags": TAGS
      },
      async body(server) {
        expect(
          (
            await discoverModels({
              provider: LM_STUDIO,
              baseUrl: server.baseUrl,
              key: undefined
            })
          ).kind
        ).toBe("unreachable");
      }
    });
  });

  it("calls a closed port unreachable", async () => {
    expect(
      (
        await discoverModels({
          provider: OLLAMA,
          baseUrl: await closedBaseUrl(),
          key: undefined
        })
      ).kind
    ).toBe("unreachable");
  });

  it("caches a result for 30 seconds then looks up again", async () => {
    let clock = 0;
    await withServer({
      replies: {
        "/v1/models": OPENAI_LIST
      },
      async body(server) {
        const discovery = new ModelDiscovery(() => clock);
        expect(
          discovery.cached({
            provider: OLLAMA,
            baseUrl: server.baseUrl
          })
        ).toBeUndefined();
        await discovery.models({
          provider: OLLAMA,
          baseUrl: server.baseUrl,
          key: undefined
        });
        await discovery.models({
          provider: OLLAMA,
          baseUrl: server.baseUrl,
          key: undefined
        });
        expect(server.seen).toHaveLength(1);
        expect(
          discovery.beginRefreshIfStale({
            provider: OLLAMA,
            baseUrl: server.baseUrl
          })
        ).toBe(false);
        clock += 31_000;
        expect(
          discovery.beginRefreshIfStale({
            provider: OLLAMA,
            baseUrl: server.baseUrl
          })
        ).toBe(true);
        expect(
          discovery.beginRefreshIfStale({
            provider: OLLAMA,
            baseUrl: server.baseUrl
          })
        ).toBe(false);
        discovery.finishRefresh({
          provider: OLLAMA,
          baseUrl: server.baseUrl
        });
        await discovery.models({
          provider: OLLAMA,
          baseUrl: server.baseUrl,
          key: undefined
        });
        expect(server.seen).toHaveLength(2);
      }
    });
  });

  it("answers cachedModels without waiting and fills the cache in the background", async () => {
    await withServer({
      replies: {
        "/v1/models": OPENAI_LIST
      },
      async body(server) {
        const discovery = new ModelDiscovery();
        expect(
          discovery.cachedModels({
            provider: OLLAMA,
            baseUrl: server.baseUrl,
            key: undefined
          })
        ).toBeUndefined();
        await discovery.models({
          provider: OLLAMA,
          baseUrl: server.baseUrl,
          key: undefined
        });
        expect(
          discovery.cachedModels({
            provider: OLLAMA,
            baseUrl: server.baseUrl,
            key: undefined
          })
        ).toEqual([testModel("a"), testModel("b")]);
      }
    });
  });
});
