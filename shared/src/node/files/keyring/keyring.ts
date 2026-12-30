import { readFile, rm } from "node:fs/promises";

import { writeOwnerFile } from "@/shared/src/node/files/owner-file.ts";
import { isNotFound } from "@/shared/src/system-error.ts";

/** What the secret goes by in a system's keyring. */
export const KEYRING_ENTRY = {
  SERVICE: "ide-code-walkthrough",
  ACCOUNT: "sign-ins"
} as const;

/** Long enough for somebody to unlock their keyring first. */
export const UNLOCK_TIMEOUT_MS = 120_000;

/** A place for one short secret of this user. */
export interface Keyring {
  /**
   * Undefined when it is known to hold none, or one nobody can open any more. Rejects when it may hold one and does not
   * say it: it is locked, was not unlocked, or gives no answer.
   */
  find(): Promise<string | undefined>;
  /** Puts it in the place of the one before. Takes text without spaces or quotes. */
  store(secret: string): Promise<void>;
}

/** A file only this user can read, as a browser keeps its own key where a system has no keyring. */
export function createKeyFile(file: string) {
  return {
    async find() {
      try {
        return await readFile(file, "utf8");
      } catch (error) {
        if (isNotFound(error)) {
          return undefined;
        }

        throw error;
      }
    },
    store: secret =>
      writeOwnerFile({
        file,
        text: secret
      }),
    forget: () => rm(file, { force: true })
  } satisfies Keyring & { forget: () => Promise<void> };
}

export type KeyFile = ReturnType<typeof createKeyFile>;
