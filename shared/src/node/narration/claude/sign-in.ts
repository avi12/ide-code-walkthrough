import { signInInBrowser } from "@/shared/src/node/narration/browser-sign-in.ts";
import type { SignInOptions } from "@/shared/src/node/narration/browser-sign-in.ts";

import { CLAUDE_HOST, SIGN_IN_URL } from "./constants.ts";
import { findChatOrganization } from "./session.ts";

/** Signs in at claude.ai's own page (with its password, a link or Google); resolves once the account's plan answers. */
export function signInToClaude(options: Omit<SignInOptions, "host" | "isSession" | "url"> = {}) {
  return signInInBrowser({
    ...options,
    url: SIGN_IN_URL,
    host: CLAUDE_HOST,
    isSession: async session => (await findChatOrganization(session)) !== undefined
  });
}
