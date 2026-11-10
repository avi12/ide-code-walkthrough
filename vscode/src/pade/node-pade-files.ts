import { readdir, readFile, stat, open } from "node:fs/promises";
import path from "node:path";
import { epochMillis } from "@ide-code-walkthrough/shared/node";
import type { EpochMillis, PadeFileSystem } from "@ide-code-walkthrough/shared/node";

const MAXIMUM_SMALL_FILE_BYTES = 64 * 1024;
/** A Codex `session_meta` line carries the whole base prompt; past this it is not a rollout worth reading. */
const MAXIMUM_FIRST_LINE_CHARACTERS = 1024 * 1024;
const READ_CHUNK_BYTES = 16 * 1024;
const JSON_EXTENSION = ".json";

const orUndefined = async <T>(read: () => Promise<T>): Promise<T | undefined> => {
  try {
    return await read();
  } catch {
    return undefined;
  }
};

/** Bounded, failure-tolerant reads of the small files PADE and the agents leave: an unreadable file is just absent. */
export const nodePadeFiles: PadeFileSystem = {
  join: (...parts) => path.join(...parts),

  jsonFiles: async (directory) => {
    const entries = await orUndefined(() => readdir(directory, { withFileTypes: true }));
    return (entries ?? [])
      .filter((entry) => entry.isFile() && entry.name.endsWith(JSON_EXTENSION))
      .map((entry) => path.join(directory, entry.name));
  },

  readSmall: async (file) => {
    const info = await orUndefined(() => stat(file));
    const isSmall = info !== undefined && info.isFile() && info.size <= MAXIMUM_SMALL_FILE_BYTES;
    return isSmall ? orUndefined(() => readFile(file, "utf8")) : undefined;
  },

  firstLine: async (file) => {
    const handle = await orUndefined(() => open(file, "r"));
    if (handle === undefined) {
      return undefined;
    }
    try {
      const buffer = Buffer.alloc(READ_CHUNK_BYTES);
      const chunks: Buffer[] = [];
      let total = 0;
      while (total < MAXIMUM_FIRST_LINE_CHARACTERS) {
        const { bytesRead } = await handle.read(buffer, 0, READ_CHUNK_BYTES, null);
        const chunk = Buffer.from(buffer.subarray(0, bytesRead));
        const lineEnd = chunk.indexOf(0x0a);
        if (bytesRead === 0 || lineEnd >= 0) {
          chunks.push(lineEnd >= 0 ? chunk.subarray(0, lineEnd) : chunk);
          const line = Buffer.concat(chunks).toString("utf8");
          return line === "" ? undefined : line;
        }
        chunks.push(chunk);
        total += bytesRead;
      }
      return undefined;
    } catch {
      return undefined;
    } finally {
      await handle.close();
    }
  },

  modifiedAt: async (file): Promise<EpochMillis> => {
    const info = await orUndefined(() => stat(file));
    return epochMillis(info === undefined ? 0 : info.mtimeMs);
  }
};
