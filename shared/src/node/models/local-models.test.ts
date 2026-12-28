import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import operatingSystem from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { modelName } from "@/shared/src/agent/models/model-catalog.ts";
import { modelId } from "@/shared/src/walkthrough/index.ts";

import { parseSessionModel } from "./default-model.ts";
import { createLocalModels } from "./local-models.ts";
import { parseOpencodeModels } from "./parse-models.ts";

let home = "";

beforeEach(async () => {
  home = await mkdtemp(path.join(operatingSystem.tmpdir(), "local-models-"));
});

afterEach(async () => {
  await rm(home, {
    recursive: true,
    force: true
  });
});

function localModels(variables: Record<string, string> = {}) {
  return createLocalModels({
    sources: {
      variables,
      home,
      opencodeOutput: async () => ""
    }
  });
}

async function put({ file, content }: { file: string; content: string }) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
}

function claudeModel({ id, name, section }: { id: string; name: string; section: string }) {
  return {
    id,
    name,
    section,
    runtime: {
      family: "opus"
    }
  };
}

describe("LocalModels", () => {
  it("names Claude models and aliases from the catalog under CLAUDE_CONFIG_DIR", async () => {
    const config = path.join(home, "config");
    const models = [
      claudeModel({
        id: "new-id",
        name: "Opus 9",
        section: "main"
      }),
      claudeModel({
        id: "old-id",
        name: "Opus 8",
        section: "overflow"
      })
    ];
    await put({
      file: path.join(config, "cache", "model-catalog", "a.json"),
      content: JSON.stringify({
        catalog: {
          config: {
            models
          }
        }
      })
    });
    const local = localModels({ CLAUDE_CONFIG_DIR: config });
    await local.refresh("claude");
    const listed = local.listed("claude");
    expect(listed.filter(model => model.isListed).map(model => model.id)).toEqual(["new-id"]);
    const names = ["opus", "old-id", "unknown"].flatMap(id => modelId(id) ?? []);
    expect(
      names.map(model =>
        modelName({
          model,
          listed
        })
      )
    ).toEqual(["Claude Opus 9", "Claude Opus 8", "Unknown"]);
  });

  it("keeps Claude's names when a file with only the ids was written beside the catalog", async () => {
    const folder = path.join(home, ".claude", "cache", "model-catalog");
    const named = claudeModel({
      id: "new-id",
      name: "Opus 9",
      section: "main"
    });
    const { id, section } = named;
    const files = {
      "a-cc.badges.json": {
        id,
        section
      },
      "a-cc.json": named
    };
    const writtenAt = new Date();
    for (const [name, model] of Object.entries(files)) {
      const file = path.join(folder, name);
      await put({
        file,
        content: JSON.stringify({
          catalog: {
            config: {
              models: [model]
            }
          }
        })
      });
      await utimes(file, writtenAt, writtenAt);
    }

    const local = localModels();
    await local.refresh("claude");
    expect(local.listed("claude").map(model => model.name)).toEqual(["Claude Opus 9"]);

    await rm(path.join(folder, "a-cc.json"));
    await local.refresh("claude");
    expect(local.listed("claude").map(model => model.id)).toEqual(["new-id"]);
  });

  it("reads Codex's cache, and tells of the change", async () => {
    await put({
      file: path.join(home, ".codex", "models_cache.json"),
      content: JSON.stringify({
        models: [
          {
            slug: "a",
            display_name: "A",
            visibility: "list"
          }
        ]
      })
    });
    const local = localModels();
    let changes = 0;
    local.onChange(() => {
      changes += 1;
    });
    await local.refresh("codex");
    expect(local.listed("codex").map(model => model.name)).toEqual(["A"]);
    expect(changes).toBe(1);
  });

  it("lists nothing for a missing or invalid file", async () => {
    await put({
      file: path.join(home, ".codex", "models_cache.json"),
      content: "{"
    });
    const local = localModels();
    await local.refresh("codex");
    await local.refresh("claude");
    expect([local.listed("codex"), local.listed("claude")]).toEqual([[], []]);
  });

  it("parses opencode's verbose list", () => {
    const output = 'openai/a\n{\n  "name": "A"\n}\nlocal/b/c\n{\n  "name": "C"\n}\n';
    expect(parseOpencodeModels(output).map(model => [model.id, model.name])).toEqual([
      ["openai/a", "A"],
      ["local/b/c", "C"]
    ]);
  });
});

describe("LocalModels.defaultOf", () => {
  it("is the model each tool's settings name, and nothing when they name none", async () => {
    await put({
      file: path.join(home, ".claude", "settings.json"),
      content: '{ "model": "claude-sonnet-5-5" }'
    });
    await put({
      file: path.join(home, ".codex", "config.toml"),
      content: 'model = "gpt-6-luna"\n[profiles.other]\nmodel = "not-this"\n'
    });
    const models = localModels();

    await Promise.all([models.refresh("claude"), models.refresh("codex"), models.refresh("opencode")]);

    expect(models.defaultOf("claude")?.id).toBe(modelId("claude-sonnet-5-5"));
    expect(models.defaultOf("codex")?.id).toBe(modelId("gpt-6-luna"));
    expect(models.defaultOf("opencode")).toBeUndefined();
  });
});

describe("parseSessionModel", () => {
  it("reads the session's model setting, or its current model, with the agent's name for it", () => {
    const fromSetting = parseSessionModel({
      configOptions: [
        {
          category: "model",
          currentValue: "openai/gpt-5.6-sol",
          options: [
            {
              value: "openai/gpt-5.6-sol",
              name: "GPT-5.6 Sol"
            }
          ]
        }
      ]
    });
    const fromList = parseSessionModel({
      models: {
        currentModelId: "gpt-4.1",
        availableModels: [
          {
            modelId: "gpt-4.1",
            name: "GPT-4.1"
          }
        ]
      }
    });

    expect(fromSetting?.name).toBe("GPT-5.6 Sol");
    expect(fromList?.name).toBe("GPT-4.1");
    expect(parseSessionModel({ configOptions: [] })).toBeUndefined();
  });
});
