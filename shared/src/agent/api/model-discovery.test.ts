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
    await withServer({ "/v1/models": OPENAI_LIST }, async server => {
      const found = await discoverModels(LM_STUDIO, server.baseUrl, testKey("k"));
      expect(found).toEqual({
        kind: "found",
        models: [testModel("a"), testModel("b")]
      });
      expect(server.seen[0]?.headers["authorization"]).toBe("Bearer k");
    });
    await withServer({ "/v1/models": OPENAI_LIST }, async server => {
      await discoverModels(LM_STUDIO, server.baseUrl, undefined);
      expect(server.seen[0]?.headers["authorization"]).toBeUndefined();
    });
  });

  it("falls back to Ollama's tags", async () => {
    await withServer({ "/api/tags": TAGS }, async server => {
      expect(await discoverModels(OLLAMA, server.baseUrl, undefined)).toEqual({
        kind: "found",
        models: [testModel("llama3:8b")]
      });
    });
  });

  it("does not try the tags for other providers", async () => {
    await withServer({ "/api/tags": TAGS }, async server => {
      expect((await discoverModels(LM_STUDIO, server.baseUrl, undefined)).kind).toBe("unreachable");
    });
  });

  it("calls a closed port unreachable", async () => {
    expect((await discoverModels(OLLAMA, await closedBaseUrl(), undefined)).kind).toBe("unreachable");
  });

  it("caches a result for 30 seconds then looks up again", async () => {
    let clock = 0;
    await withServer({ "/v1/models": OPENAI_LIST }, async server => {
      const discovery = new ModelDiscovery(() => clock);
      expect(discovery.cached(OLLAMA, server.baseUrl)).toBeUndefined();
      await discovery.models(OLLAMA, server.baseUrl, undefined);
      await discovery.models(OLLAMA, server.baseUrl, undefined);
      expect(server.seen).toHaveLength(1);
      expect(discovery.beginRefreshIfStale(OLLAMA, server.baseUrl)).toBe(false);
      clock += 31_000;
      expect(discovery.beginRefreshIfStale(OLLAMA, server.baseUrl)).toBe(true);
      expect(discovery.beginRefreshIfStale(OLLAMA, server.baseUrl)).toBe(false);
      discovery.finishRefresh(OLLAMA, server.baseUrl);
      await discovery.models(OLLAMA, server.baseUrl, undefined);
      expect(server.seen).toHaveLength(2);
    });
  });

  it("answers cachedModels without waiting and fills the cache in the background", async () => {
    await withServer({ "/v1/models": OPENAI_LIST }, async server => {
      const discovery = new ModelDiscovery();
      expect(discovery.cachedModels(OLLAMA, server.baseUrl, undefined)).toBeUndefined();
      await discovery.models(OLLAMA, server.baseUrl, undefined);
      expect(discovery.cachedModels(OLLAMA, server.baseUrl, undefined)).toEqual([testModel("a"), testModel("b")]);
    });
  });
});
