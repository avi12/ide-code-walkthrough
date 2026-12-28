import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import type { KeyValueStore } from "@ide-code-walkthrough/shared/host/recents";

import type { JsonObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import { readObject, withEntry } from "@/visualstudio/host/src/ports/json-entries.ts";

const NAME_HEX_LENGTH = 16;

/** The state file of `root` in `folder`: the first 16 hex of the root's SHA-256, so each solution keeps its own. */
export function mementoPath({ folder, root }: { folder: string; root: string | undefined }) {
  const name = createHash("sha256")
    .update(root ?? "")
    .digest("hex")
    .slice(0, NAME_HEX_LENGTH);
  return join(folder, `${name}.json`);
}

/** Workspace state (the recent chats) kept in one JSON file: read once, written through on every update. */
export function mementoFile(path: string) {
  let values: JsonObject = readObject(path) ?? {};
  let writing = Promise.resolve();
  return {
    get: key => values[key],
    update(key, value) {
      values = withEntry({
        values,
        key,
        value
      });
      const text = JSON.stringify(values);
      async function write() {
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, text);
      }
      // One write at a time, in order (even after a failed one), so the last update is what stays on disk
      writing = writing.then(write, write);
      return writing;
    }
  } satisfies KeyValueStore;
}
