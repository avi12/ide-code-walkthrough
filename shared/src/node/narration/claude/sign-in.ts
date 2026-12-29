import { z } from "zod";

import type { Devtools } from "@/shared/src/node/copilot/page/devtools.ts";
import { versionSchema } from "@/shared/src/node/copilot/page/tab.ts";
import { signInInBrowser } from "@/shared/src/node/narration/browser-sign-in.ts";

import { CLAUDE_HOST, SIGN_IN_URL, SIGNED_IN_URL } from "./constants.ts";
import { claudeSessionStore } from "./session-store.ts";
import { browserSessionSchema } from "./session.ts";
import { fetchClaudeVoices } from "./voice-list.ts";
import { claudeVoices } from "./voices.ts";

const cookiesSchema = z.object({
  cookies: z.array(
    z.object({
      name: z.string(),
      value: z.string(),
      domain: z.string()
    })
  )
});

/** The cookies of a signed-in claude.ai and its voices, which it lists only for a signed-in account. */
async function readSession(devtools: Devtools) {
  const { userAgent } = versionSchema.parse(await devtools.send({ method: "Browser.getVersion" }));
  const { cookies } = cookiesSchema.parse(await devtools.send({ method: "Storage.getCookies" }));
  const { data: session } = browserSessionSchema.safeParse({
    cookie: cookies
      .filter(({ domain }) => domain.endsWith(CLAUDE_HOST))
      .map(({ name, value }) => `${name}=${value}`)
      .join("; "),
    // As the window said it, which Cloudflare ties its clearance to: this is the same browser, unseen
    userAgent: userAgent.replace("HeadlessChrome", "Chrome")
  });
  const voices = session === undefined ? undefined : await fetchClaudeVoices(session);
  return session === undefined || voices === undefined
    ? undefined
    : {
        session,
        voices
      };
}

/** Signs in at claude.ai's own page (with its password, a link or Google) and keeps the session and the voices. */
export async function signInToClaude(signal?: AbortSignal) {
  const { session, voices } = await signInInBrowser({
    url: SIGN_IN_URL,
    signedInUrl: SIGNED_IN_URL,
    read: readSession,
    signal
  });
  await claudeSessionStore.save(session);
  await claudeVoices.keep(voices);
}
