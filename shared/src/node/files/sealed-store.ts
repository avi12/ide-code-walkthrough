import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";

import type { z } from "zod";

import { readProtectedFile, writeProtectedFile } from "./protected-file.ts";

/** One secret in a file, sealed to this operating-system account. */
export interface SealedStore<Secret> {
  /** Undefined until one was saved; a file that cannot be read back counts as none. */
  load(): Promise<Secret | undefined>;
  save(secret: Secret): Promise<void>;
  forget(): Promise<void>;
}

export function createSealedStore<Secret>({ file, schema }: { file: string; schema: z.ZodType<Secret> }) {
  let cached: Secret | undefined;
  return {
    async load() {
      if (cached !== undefined) {
        return cached;
      }

      if (!existsSync(file)) {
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
      await writeProtectedFile({
        file,
        text: JSON.stringify(schema.parse(secret))
      });
      cached = secret;
    },
    async forget() {
      cached = undefined;
      await rm(file, { force: true });
    }
  } satisfies SealedStore<Secret>;
}
