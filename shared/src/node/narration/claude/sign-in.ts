import { z } from "zod";

import type { Devtools } from "@/shared/src/node/copilot/page/devtools.ts";
import { versionSchema } from "@/shared/src/node/copilot/page/tab.ts";
import { signInInBrowser } from "@/shared/src/node/narration/browser-sign-in.ts";

import { CLAUDE_HOST, SIGN_IN_URL } from "./constants.ts";
import { claudeSessionStore } from "./session-store.ts";
import { browserSessionSchema, findChatOrganization } from "./session.ts";

const cookiesSchema = z.object({
  cookies: z.array(
    z.object({
      name: z.string(),
      value: z.string(),
      domain: z.string()
    })
  )
});

/** The cookies of a signed-in claude.ai, once they pass a lookup only a signed-in account does. */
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
  const isSignedIn = session !== undefined && (await findChatOrganization(session)) !== undefined;
  return isSignedIn ? session : undefined;
}

/** Signs in at claude.ai's own page (with its password, a link or Google) and keeps the session. */
export async function signInToClaude(signal?: AbortSignal) {
  await claudeSessionStore.save(
    await signInInBrowser({
      url: SIGN_IN_URL,
      read: readSession,
      signal
    })
  );
}
