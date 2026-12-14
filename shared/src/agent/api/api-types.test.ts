import { describe, expect, it } from "vitest";

import { BUILT_IN_AGENT_IDS } from "@/shared/src/agent-contract.ts";

import {
  API_PROVIDERS,
  apiKeyOrUndefined,
  apiProviderById,
  baseUrl,
  baseUrlOrUndefined,
  resolveUrl,
  scrubKey
} from "./api-types.ts";

describe("API providers", () => {
  it("has exactly the twelve providers, each an agent id and unique", () => {
    const ids = API_PROVIDERS.map(provider => provider.id);
    expect(ids).toHaveLength(12);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(BUILT_IN_AGENT_IDS).toContain(id);
    }
  });

  it("gives a hosted provider that needs a key its variable, address and default model", () => {
    for (const provider of API_PROVIDERS.filter(candidate => candidate.access === "key-required")) {
      expect(provider.keyVariable, provider.id).toBeDefined();
      expect(provider.defaultBaseUrl, provider.id).toBeDefined();
      expect(provider.defaultModel, provider.id).toBeDefined();
    }
  });

  it("marks only Ollama and LM Studio as local", () => {
    expect(API_PROVIDERS.filter(provider => provider.isLocal).map(provider => provider.id)).toEqual([
      "ollama",
      "lm-studio"
    ]);
    expect(apiProviderById("claude")).toBeUndefined();
  });
});

describe("API values", () => {
  it("accepts http(s) addresses only and drops a trailing slash", () => {
    expect(baseUrlOrUndefined(" http://localhost:11434/v1/ ")).toBe("http://localhost:11434/v1");
    expect(baseUrlOrUndefined("ftp://x")).toBeUndefined();
    expect(baseUrlOrUndefined("nope")).toBeUndefined();
    expect(baseUrlOrUndefined(undefined)).toBeUndefined();
    expect(() => baseUrl("nope")).toThrow();
  });

  it("resolves a path under the base", () => {
    expect(
      resolveUrl({
        base: baseUrl("http://h/v1"),
        path: "/models"
      })
    ).toBe("http://h/v1/models");
  });

  it("treats a blank key as none and scrubs a key from text", () => {
    expect(apiKeyOrUndefined("  ")).toBeUndefined();
    const key = apiKeyOrUndefined("sk-1");
    expect(
      scrubKey({
        text: "bad sk-1 sk-1",
        key
      })
    ).toBe("bad *** ***");
    expect(
      scrubKey({
        text: "same",
        key: undefined
      })
    ).toBe("same");
  });
});
