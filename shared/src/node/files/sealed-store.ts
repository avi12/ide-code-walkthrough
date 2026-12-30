import { rm, stat } from "node:fs/promises";

import type { z } from "zod";

import { readProtectedFile, writeProtectedFile } from "./protected-file.ts";

/** One secret in a file, sealed to this operating-system account. */
export interface SealedStore<Secret> {
  /**
   * Undefined until one was saved; a file that cannot be read back counts as none. Another IDE of this user may save or
   * forget it too, so the same secret is given again only while its file is untouched.
   */
  load(): Promise<Secret | undefined>;
  /** A secret that can't be kept safe is not written: it is then known only until the IDE closes. */
  save(secret: Secret): Promise<void>;
  forget(): Promise<void>;
}

/** When the file was last written; undefined when there is none. */
async function writtenAt(file: string) {
  try {
    return (await stat(file)).mtimeMs;
  } catch {
    return undefined;
  }
}

export function createSealedStore<Secret>({ file, schema }: { file: string; schema: z.ZodType<Secret> }) {
  let cached: Secret | undefined;
  let cachedFrom: number | undefined;
  return {
    async load() {
      const written = await writtenAt(file);
      const isUntouched = cached !== undefined && written === cachedFrom;
      if (isUntouched) {
        return cached;
      }

      cached = undefined;
      cachedFrom = written;

      if (written === undefined) {
        return undefined;
      }

      try {
        cached = schema.parse(JSON.parse(await readProtectedFile(file)));
      } catch {
        return undefined;
      }
      return cached;
    },
    async save(secret) {
      const text = JSON.stringify(schema.parse(secret));
      cached = secret;
      await writeProtectedFile({
        file,
        text
      }).catch(() => {});
      cachedFrom = await writtenAt(file);
    },
    async forget() {
      cached = undefined;
      await rm(file, { force: true });
    }
  } satisfies SealedStore<Secret>;
}
