import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import { z } from "zod";

import { translate } from "@/shared/src/i18n/index.ts";
import { findCopilotBrowser } from "@/shared/src/node/copilot/page/browser.ts";
import { browserWindowClosed, launchDevtools } from "@/shared/src/node/copilot/page/devtools.ts";
import { HEADLESS_ARGS, openTab, PROFILE_ARGS } from "@/shared/src/node/copilot/page/tab.ts";
import { forgetVisits, hasVisited } from "@/shared/src/node/copilot/page/visits.ts";
import { siteCookiesSchema } from "@/shared/src/node/narration/site-session.ts";
import type { SiteSession } from "@/shared/src/node/narration/site-session.ts";
import { createTurns } from "@/shared/src/node/turns.ts";

/**
 * One browser profile for every service's sign-in, kept between them: a listener who signed in to one service with Google
 * is already signed in to Google when the next asks, and only confirms it. The profile holds those cookies as any
 * browser's does, so `forgetSignIns` deletes it.
 */
const SIGN_IN_PROFILE = path.join(homedir(), ".ide-code-walkthrough", "sign-in-browser");
/** Edge signs a new profile in by itself and brings the user's extensions along, which open pages over the sign-in. */
const SIGN_IN_ARGS = [
  `--user-data-dir=${SIGN_IN_PROFILE}`,
  ...PROFILE_ARGS,
  "--disable-sync",
  "--disable-extensions",
  "--disable-background-mode"
] as const;

const GIVE_UP_MS = 10 * 60_000;
const DELETE_RETRIES = 10;
const DELETE_DELAY_MS = 250;

const BLANK_PAGE = "about:blank";
const cookiesReplySchema = z.object({ cookies: siteCookiesSchema });

const inTurn = createTurns();

function signInBrowser() {
  const browser = findCopilotBrowser({
    platform: process.platform,
    environment: process.env,
    home: homedir()
  });
  if (browser === undefined) {
    throw new Error(translate("voices_sign_in_no_browser"));
  }

  return browser;
}

/** The cookies the sign-in left for `origin`, as the browser itself hands them out. No page is opened for it. */
async function readCookies(origin: string) {
  const devtools = launchDevtools({
    browser: signInBrowser(),
    args: [...SIGN_IN_ARGS, ...HEADLESS_ARGS, BLANK_PAGE]
  });
  try {
    const tab = await openTab({
      devtools,
      url: BLANK_PAGE
    });
    const reply = await tab.send({
      method: "Network.getCookies",
      params: {
        urls: [origin]
      }
    });
    return cookiesReplySchema.parse(reply).cookies;
  } finally {
    await devtools.close();
  }
}

/**
 * Opens a service's own sign-in in an ordinary window, which closes by itself once it has been on a page that starts
 * with `signedInUrl`, or when the listener closes it. The window is not driven in any way (Google turns a sign-in down
 * in a browser that software controls): the browser's own history tells where it is. The sign-in is then handed to
 * `session`, and this is the only time a browser runs: `read`, and all that is asked later, is plain HTTPS.
 */
export async function signInInBrowser<Result>({
  url,
  signedInUrl,
  session,
  read,
  signal
}: {
  url: string;
  /** How the address of a page begins that is only reached signed in. */
  signedInUrl: string;
  session: SiteSession;
  /** Asks the service what the sign-in was for; undefined when it knows nobody. */
  read: () => Promise<Result | undefined>;
  signal?: AbortSignal | undefined;
}) {
  const giveUp = AbortSignal.timeout(GIVE_UP_MS);
  await inTurn(async () => {
    await forgetVisits(SIGN_IN_PROFILE);
    await browserWindowClosed({
      browser: signInBrowser(),
      args: [...SIGN_IN_ARGS, `--app=${url}`],
      isDone: () =>
        hasVisited({
          profile: SIGN_IN_PROFILE,
          url: signedInUrl
        }),
      signal: signal === undefined ? giveUp : AbortSignal.any([signal, giveUp])
    });
    await session.keep(await readCookies(session.origin));
  });
  const result = await read();
  if (result === undefined) {
    await session.forget();
    throw new Error(translate("voices_sign_in_nobody"));
  }

  return result;
}

/** Signs out of every service's browser at once: the profile, and so Google's cookies in it, is deleted. */
export function forgetSignIns() {
  return rm(SIGN_IN_PROFILE, {
    recursive: true,
    force: true,
    maxRetries: DELETE_RETRIES,
    retryDelay: DELETE_DELAY_MS
  });
}
