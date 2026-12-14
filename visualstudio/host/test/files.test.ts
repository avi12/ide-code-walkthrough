import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mementoFile, mementoPath } from "@/visualstudio/host/src/ports/memento-file.ts";
import { createSettingsFile } from "@/visualstudio/host/src/ports/settings-file.ts";

let folder = "";

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "walkthrough-host-"));
});

afterEach(() => {
  rmSync(folder, {
    recursive: true,
    force: true
  });
});

function ignore() {
  return undefined;
}

describe("SettingsFile", () => {
  it("reads a missing file as empty and writes keys without the prefix", async () => {
    const path = join(folder, "settings.json");
    const settings = createSettingsFile({
      path,
      log: ignore
    });
    expect(settings.reader.get("narration.voice")).toBeUndefined();

    await settings.writer.update("narration.voice", "en-US-AriaNeural");
    await settings.writer.update("agent", "claude");
    await settings.writer.update("agent", undefined);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ "narration.voice": "en-US-AriaNeural" });
    expect(settings.reader.get("narration.voice")).toBe("en-US-AriaNeural");
  });

  it("reads the values already on disk", () => {
    const path = join(folder, "settings.json");
    writeFileSync(path, '{"agent":"codex"}');
    expect(
      createSettingsFile({
        path,
        log: ignore
      }).reader.get("agent")
    ).toBe("codex");
  });

  it("tells when the file is edited from outside, and keeps the last good values through a broken edit", async () => {
    const path = join(folder, "settings.json");
    const settings = createSettingsFile({
      path,
      log: ignore
    });
    const onChange = vi.fn();
    settings.watch(onChange);
    writeFileSync(path, '{"agent":"gemini"}');
    await vi.waitFor(() => {
      expect(onChange).toHaveBeenCalled();
    });
    expect(settings.reader.get("agent")).toBe("gemini");

    writeFileSync(path, '{"agent":');
    await new Promise(resolve => {
      setTimeout(resolve, 50);
    });
    expect(settings.reader.get("agent")).toBe("gemini");
    settings.dispose();
  });
});

describe("mementoFile", () => {
  it("names each root's file by the first 16 hex of its SHA-256", () => {
    const path = mementoPath({
      folder,
      root: "C:/src/app"
    });
    expect(path).toMatch(/[\\/][0-9a-f]{16}\.json$/);
    expect(
      mementoPath({
        folder,
        root: "C:/src/other"
      })
    ).not.toBe(path);
  });

  it("writes every update through and reads it back in a new store", async () => {
    const path = mementoPath({
      folder: join(folder, "state"),
      root: "C:/src/app"
    });
    const store = mementoFile(path);
    await store.update("recents", [{ id: "a" }]);
    await store.update("gone", 1);
    await store.update("gone", undefined);
    expect(store.get("recents")).toEqual([{ id: "a" }]);
    expect(mementoFile(path).get("recents")).toEqual([{ id: "a" }]);
    expect(mementoFile(path).get("gone")).toBeUndefined();
  });
});
