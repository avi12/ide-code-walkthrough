import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import operatingSystem from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DAY_MS } from "@/shared/src/time.ts";

import { createPublishedModels } from "./published-models.ts";

let folder = "";
let file = "";

beforeEach(async () => {
  folder = await mkdtemp(path.join(operatingSystem.tmpdir(), "published-models-"));
  file = path.join(folder, "api-models.json");
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(folder, {
    recursive: true,
    force: true
  });
});

function published({
  id,
  date,
  output = "text",
  hasTools = true
}: {
  id: string;
  date: string;
  output?: string;
  hasTools?: boolean;
}) {
  return {
    id,
    name: `Name of ${id}`,
    release_date: date,
    tool_call: hasTools,
    modalities: {
      output: [output]
    }
  };
}

function catalog(models: readonly ReturnType<typeof published>[]) {
  return JSON.stringify({
    openai: {
      models: Object.fromEntries(models.map(model => [model.id, model]))
    },
    unheard: {
      models: {}
    }
  });
}

describe("the hosted APIs' models", () => {
  it("are the ones that answer in text and use tools, newest first, by their published names", async () => {
    const read = createPublishedModels({
      file,
      download: async () =>
        catalog([
          published({
            id: "old",
            date: "2025-01-01"
          }),
          published({
            id: "new",
            date: "2026-01-01"
          }),
          published({
            id: "painter",
            date: "2026-02-01",
            output: "image"
          }),
          published({
            id: "embedding",
            date: "2026-03-01",
            hasTools: false
          })
        ])
    });
    expect((await read("openai-api")).map(({ id, name }) => [id, name])).toEqual([
      ["new", "Name of new"],
      ["old", "Name of old"]
    ]);
    expect(await read("anthropic-api")).toEqual([]);
  });

  it("are downloaded once, however many ask, and not at all for an agent the catalog lacks", async () => {
    const download = vi.fn(async () =>
      catalog([
        published({
          id: "only",
          date: "2026-01-01"
        })
      ])
    );
    const read = createPublishedModels({
      file,
      download
    });
    expect(await read("claude")).toEqual([]);
    expect(download).not.toHaveBeenCalled();
    await Promise.all([read("openai-api"), read("groq-api")]);
    await read("openai-api");
    expect(download).toHaveBeenCalledTimes(1);
  });

  it("stay as they were kept while an old list is replaced", async () => {
    const kept = {
      fetchedAt: Date.now() - 2 * DAY_MS,
      models: {
        openai: [
          {
            id: "before",
            name: "Before"
          }
        ]
      }
    };
    await writeFile(file, JSON.stringify(kept));
    const read = createPublishedModels({
      file,
      download: async () =>
        catalog([
          published({
            id: "after",
            date: "2026-01-01"
          })
        ])
    });
    expect((await read("openai-api")).map(({ id }) => id)).toEqual(["before"]);
    await vi.waitFor(async () => expect(await readFile(file, "utf8")).toContain("after"));
    expect((await read("openai-api")).map(({ id }) => id)).toEqual(["after"]);
  });

  it("are none, with a warning, when the catalog cannot be had", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const read = createPublishedModels({
      file,
      download: () => Promise.reject(new Error("offline"))
    });
    expect(await read("openai-api")).toEqual([]);
    expect(warn).toHaveBeenCalled();
  });
});
