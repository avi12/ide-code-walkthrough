import { createReadStream } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

import { epochMillis } from "@/shared/src/node/index.ts";
import type { PadeFileSystem } from "@/shared/src/node/index.ts";

const MAXIMUM_SMALL_FILE_BYTES = 64 * 1024;
/** A Codex `session_meta` line carries the whole base prompt; past this it is not a rollout worth reading. */
const MAXIMUM_FIRST_LINE_BYTES = 1024 * 1024;
const LINE_FEED = 0x0a;
const JSON_EXTENSION = ".json";

async function firstLine(file: string) {
  const parts: Buffer[] = [];
  let total = 0;
  for await (const chunk of createReadStream(file, { end: MAXIMUM_FIRST_LINE_BYTES - 1 })) {
    const lineEnd = chunk.indexOf(LINE_FEED);
    if (lineEnd >= 0) {
      return Buffer.concat([...parts, chunk.subarray(0, lineEnd)]).toString("utf8");
    }

    parts.push(chunk);
    total += chunk.length;
  }
  return total < MAXIMUM_FIRST_LINE_BYTES ? Buffer.concat(parts).toString("utf8") : undefined;
}

async function orUndefined<T>(read: () => Promise<T>) {
  try {
    return await read();
  } catch {
    return undefined;
  }
}

/** Bounded, failure-tolerant reads of the small files PADE and the agents leave: an unreadable file is just absent. */
export const nodePadeFiles: PadeFileSystem = {
  join: (...parts) => path.join(...parts),
  async jsonFiles(directory) {
    const entries = await orUndefined(() => readdir(directory, { withFileTypes: true }));
    return (entries ?? [])
      .filter(entry => entry.isFile() && entry.name.endsWith(JSON_EXTENSION))
      .map(entry => path.join(directory, entry.name));
  },
  async readSmall(file) {
    const info = await orUndefined(() => stat(file));
    const isSmall = info !== undefined && info.isFile() && info.size <= MAXIMUM_SMALL_FILE_BYTES;
    return isSmall ? orUndefined(() => readFile(file, "utf8")) : undefined;
  },
  async firstLine(file) {
    const line = await orUndefined(() => firstLine(file));
    return line === "" ? undefined : line;
  },
  async modifiedAt(file) {
    const info = await orUndefined(() => stat(file));
    return epochMillis(info?.mtimeMs ?? 0);
  }
};
