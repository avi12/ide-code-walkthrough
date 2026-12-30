import { describe, expect, it, vi } from "vitest";

import type { ApiKey } from "@/shared/src/agent/api/api-types.ts";
import { requireApiProvider } from "@/shared/src/agent/api/api-types.ts";
import { closedBaseUrl, startFakeServer } from "@/shared/src/agent/api/fake-server.ts";
import { brand } from "@/shared/src/brand.ts";

import { createModelDiscovery, discoverModels } from "./model-discovery.ts";

const OPENAI_LIST = {
  status: 200,
  body: '{"data":[{"id":"a"},{"id":"b"}]}'
};
const OPENAI = { "/v1/models": OPENAI_LIST };
const TAGS = {
  "/api/tags": {
    status: 200,
    body: '{"models":[{"name":"llama3:8b"}]}'
  }
};
const OLLAMA = {
  provider: requireApiProvider("ollama"),
  key: undefined
};
const LM_STUDIO = {
  provider: requireApiProvider("lm-studio"),
  key: undefined
};

describe("model discovery", () => {
  it("keeps the list it has while the server fails, and drops it on a refusal", async () => {
    const replies = { ...OPENAI };
    await using server = await startFakeServer(replies);
    const discovery = createModelDiscovery();
    const target = {
      ...LM_STUDIO,
      baseUrl: server.baseUrl
    };
    await discovery.refresh(target);
    replies["/v1/models"] = {
      status: 503,
      body: ""
    };
    expect(await discovery.refresh(target)).toMatchObject({ kind: "found" });
    replies["/v1/models"] = {
      status: 401,
      body: ""
    };
    expect(await discovery.refresh(target)).toMatchObject({ kind: "unreachable" });
  });

  it("lists OpenAI-style ids and sends the key only when there is one", async () => {
    await using server = await startFakeServer(OPENAI);
    const { baseUrl } = server;
    const found = await discoverModels({
      ...LM_STUDIO,
      baseUrl,
      key: brand<ApiKey>("k")
    });
    expect(found).toEqual({
      kind: "found",
      models: ["a", "b"]
    });
    await discoverModels({
      ...LM_STUDIO,
      baseUrl
    });
    expect(server.seen.map(({ headers }) => headers["authorization"])).toEqual(["Bearer k", undefined]);
  });

  it("falls back to Ollama's tags, and to them for no other provider", async () => {
    await using server = await startFakeServer(TAGS);
    const { baseUrl } = server;
    expect(
      await discoverModels({
        ...OLLAMA,
        baseUrl
      })
    ).toEqual({
      kind: "found",
      models: ["llama3:8b"]
    });
    expect(
      await discoverModels({
        ...LM_STUDIO,
        baseUrl
      })
    ).toMatchObject({ kind: "unreachable" });
  });

  it("calls a closed port unreachable", async () => {
    expect(
      await discoverModels({
        ...OLLAMA,
        baseUrl: await closedBaseUrl()
      })
    ).toMatchObject({ kind: "unreachable" });
  });

  it("caches a result for 30 seconds then looks up again", async () => {
    let clock = 0;
    await using server = await startFakeServer(OPENAI);
    const discovery = createModelDiscovery(() => clock);
    const lookup = {
      ...OLLAMA,
      baseUrl: server.baseUrl
    };
    await discovery.models(lookup);
    await discovery.models(lookup);
    expect(server.seen).toHaveLength(1);
    clock += 31_000;
    await discovery.models(lookup);
    expect(server.seen).toHaveLength(2);
  });

  it("answers cachedModels without waiting, and asks once in the background however often it is called", async () => {
    await using server = await startFakeServer(OPENAI);
    const discovery = createModelDiscovery();
    const lookup = {
      ...OLLAMA,
      baseUrl: server.baseUrl
    };
    expect(discovery.cachedModels(lookup)).toBeUndefined();
    await vi.waitFor(() => expect(discovery.cachedModels(lookup)).toEqual(["a", "b"]));
    expect(server.seen).toHaveLength(1);
  });
});
