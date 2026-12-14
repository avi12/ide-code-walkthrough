import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";

import { contentHash } from "@ide-code-walkthrough/shared";
import { type FileHasher, MAX_HASHED_FILE_BYTES } from "@ide-code-walkthrough/shared/reliance";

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
  }
} satisfies FileHasher;
