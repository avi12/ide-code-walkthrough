import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { watchBridgeFolder } from "./bridge-watch.ts";

describe("watching PADE's discovery files", () => {
  it("reports a file appearing in a folder made later, then leaving it", async () => {
    const root = await mkdtemp(join(tmpdir(), "pade-watch-"));
    const folder = join(root, "ide-bridge");
    const onChange = vi.fn();
    const stop = watchBridgeFolder({
      path: folder,
      onChange,
      interval: 20
    });

    const draft = join(root, "draft");
    await writeFile(draft, "{}");
    await mkdir(folder);
    await vi.waitFor(() => {
      expect(onChange).toHaveBeenCalled();
    });

    await rename(draft, join(folder, "project.json"));
    onChange.mockClear();
    await rm(join(folder, "project.json"));
    await vi.waitFor(() => {
      expect(onChange).toHaveBeenCalled();
    });

    stop();
    await rm(root, {
      recursive: true,
      force: true
    });
  });
});
