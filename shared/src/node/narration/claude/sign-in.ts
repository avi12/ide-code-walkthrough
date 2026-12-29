import { signInInBrowser } from "@/shared/src/node/narration/browser-sign-in.ts";

import { SIGN_IN_URL, SIGNED_IN_URL } from "./constants.ts";
import { askClaude } from "./page.ts";
import { claudeVoices, readClaudeVoices } from "./voices.ts";

/**
 * Signs in at claude.ai's own page (with its password, a link or Google) and keeps the voices. Nothing is sealed: the
 * sign-in stays in the browser profile, as a browser's does, and every later read opens a claude.ai page there.
 */
export async function signInToClaude(signal?: AbortSignal) {
  const voices = await signInInBrowser({
    url: SIGN_IN_URL,
    signedInUrl: SIGNED_IN_URL,
    read: devtools =>
      askClaude({
        devtools,
        request: {
          kind: "voices"
        }
      }).then(readClaudeVoices),
    signal
  });
  await claudeVoices.keep(voices);
}
