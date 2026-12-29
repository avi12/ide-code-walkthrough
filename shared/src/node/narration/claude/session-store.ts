import { homedir } from "node:os";
import path from "node:path";

import { createSealedStore } from "@/shared/src/node/files/sealed-store.ts";
import type { SealedStore } from "@/shared/src/node/files/sealed-store.ts";

import { browserSessionSchema } from "./session.ts";
import type { BrowserSession } from "./session.ts";

const SESSION_FILE = path.join(homedir(), ".ide-code-walkthrough", "claude-session.dpapi");

/** Where the signed-in session is kept. */
export type SessionStore = SealedStore<BrowserSession>;

export function createSessionStore(file = SESSION_FILE) {
  return createSealedStore({
    file,
    schema: browserSessionSchema
  }) satisfies SessionStore;
}

/** The one store of this process: the sign-in saves into it and the voice reads from it. */
export const claudeSessionStore = createSessionStore();
