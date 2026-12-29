import { signInInBrowser } from "@/shared/src/node/narration/browser-sign-in/browser-sign-in.ts";
import type { SignInOptions } from "@/shared/src/node/narration/browser-sign-in/browser-sign-in.ts";

import { SIGN_IN_URL, SIGNED_IN_URL } from "./constants.ts";
import { claudeSession } from "./service.ts";
import { claudeVoices, fetchClaudeVoices } from "./voices.ts";

/** Signs in at claude.ai's own page (with its password, a link or Google) and keeps the voices beside the sign-in. */
export async function signInToClaude(options: SignInOptions) {
  await claudeVoices.keep(
    await signInInBrowser({
      ...options,
      url: SIGN_IN_URL,
      signedInUrl: SIGNED_IN_URL,
      session: claudeSession,
      read: fetchClaudeVoices,
      isReadInBrowser: true
    })
  );
}
