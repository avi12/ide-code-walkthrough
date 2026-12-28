import { describe, expect, it } from "vitest";

import { API_PROVIDERS } from "@/shared/src/agent/api/api-types.ts";
import { modelName, modelSuggestions } from "@/shared/src/agent/models/model-catalog.ts";
import { modelId } from "@/shared/src/walkthrough/index.ts";

import { readableModelName } from "./readable-name.ts";

describe("a name read out of a model's id", () => {
  it.each([
    ["claude-opus-5-6", "Claude Opus 5.6"],
    ["claude-newname-12", "Claude Newname 12"],
    ["claude-opus-5-6[1m]", "Claude Opus 5.6 (1M)"],
    ["claude-haiku-4-5-20251001", "Claude Haiku 4.5 (2025-10-01)"],
    ["anthropic/claude-sonnet-4.5", "Claude Sonnet 4.5"],
    ["gpt-5-mini", "GPT-5 Mini"],
    ["gpt-4o-2024-08-06", "GPT-4o (2024-08-06)"],
    ["openai/gpt-oss-120b", "GPT-OSS 120B"],
    ["o3-mini", "o3 Mini"],
    ["mistral-large-latest", "Mistral Large"],
    ["mistral-large-2411", "Mistral Large 2411"],
    ["deepseek-chat", "DeepSeek Chat"],
    ["Llama-3.3-70B-Instruct", "Llama 3.3 70B Instruct"],
    ["mixtral-8x7b", "Mixtral 8x7B"],
    ["qwen2.5-coder:32b-instruct-q4_K_M", "Qwen2.5 Coder 32B Instruct Q4_K_M"]
  ])("reads %s as %s", (id, name) => {
    expect(readableModelName(id)).toBe(name);
  });

  it("falls back to the id when nothing in it can be read", () => {
    expect(readableModelName("---")).toBe("---");
  });
});

describe("the name shown for a model", () => {
  const [model] = [modelId("maker-model-2")].flatMap(id => id ?? []);

  it("is the tool's own one, and is read out of the id when the tool gives none or repeats the id", () => {
    const names = ["Model Two", undefined, model].map(name =>
      model === undefined
        ? undefined
        : modelName({
            model,
            listed: [
              {
                id: model,
                name,
                isListed: true
              }
            ]
          })
    );
    expect(names).toEqual(["Model Two", "Maker Model 2", "Maker Model 2"]);
  });

  it("is never the id of a model a hosted API offers or answers with", () => {
    const offered = API_PROVIDERS.flatMap(provider => [
      ...modelSuggestions({
        agent: provider.id,
        local: () => [],
        discovered: () => undefined
      }),
      ...(provider.defaultModel === undefined ? [] : [provider.defaultModel])
    ]);
    const shownAsId = offered.filter(
      id =>
        modelName({
          model: id,
          listed: []
        }) === String(id)
    );
    expect(offered.length).toBeGreaterThan(0);
    expect(shownAsId).toEqual([]);
  });
});
