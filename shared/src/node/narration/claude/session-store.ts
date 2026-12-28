import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import { browserSessionSchema } from "@/shared/src/node/narration/browser-sign-in.ts";
import type { BrowserSession } from "@/shared/src/node/narration/browser-sign-in.ts";

import { readProtectedFile, writeProtectedFile } from "./protected-file.ts";

const SESSION_FILE = path.join(homedir(), ".ide-code-walkthrough", "claude-session.dpapi");

/** Where the signed-in session is kept, sealed to this operating-system account. */
export interface SessionStore {
  /** Undefined until the listener has signed in; a file that cannot be read back counts as not signed in. */
  load(): Promise<BrowserSession | undefined>;
  save(session: BrowserSession): Promise<void>;
  forget(): Promise<void>;
}

export function createSessionStore(file = SESSION_FILE) {
  let cached: BrowserSession | undefined;
  return {
    async load() {
      if (cached !== undefined) {
        return cached;
      }

      if (!existsSync(file)) {
        return undefined;
      }

      try {
        cached = browserSessionSchema.parse(JSON.parse(await readProtectedFile(file)));
      } catch {
        return undefined;
      }
      return cached;
    },
    async save(session) {
      await writeProtectedFile({
        file,
        text: JSON.stringify(browserSessionSchema.parse(session))
      });
      cached = session;
    },
    async forget() {
      cached = undefined;
      await rm(file, { force: true });
    }
  } satisfies SessionStore;
}

/** The one store of this process: the sign-in saves into it and the voice reads from it. */
export const claudeSessionStore = createSessionStore();
