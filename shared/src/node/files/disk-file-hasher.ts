import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";

import { contentHash } from "@/shared/src/index.ts";
import { type FileHasher, MAX_HASHED_FILE_BYTES } from "@/shared/src/reliance/reliance-ports.ts";

/** SHA-256 of a file's bytes from disk; files over 1 MB, missing or unreadable ones are not tracked. */
export const diskFileHasher = {
  async hash(file) {
    try {
      const { size } = await stat(file);
      if (size > MAX_HASHED_FILE_BYTES) {
        return undefined;
      }

      return contentHash(
        createHash("sha256")
          .update(await readFile(file))
          .digest("hex")
      );
    } catch {
      return undefined;
    }
  },
  async modifiedAt(file) {
    try {
      return (await stat(file)).mtimeMs;
    } catch {
      return undefined;
    }
  }
} satisfies FileHasher;
