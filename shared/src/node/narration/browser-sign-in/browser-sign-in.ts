import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import { z } from "zod";

import { translate } from "@/shared/src/i18n/index.ts";
import { findCopilotBrowser } from "@/shared/src/node/copilot/page/browser.ts";
import { launchDevtools } from "@/shared/src/node/copilot/page/devtools.ts";
import { HEADLESS_ARGS, openTab, PROFILE_ARGS } from "@/shared/src/node/copilot/page/tab.ts";
import { siteCookiesSchema } from "@/shared/src/node/narration/site-session.ts";
import type { SiteSession } from "@/shared/src/node/narration/site-session.ts";
import { createTurns } from "@/shared/src/node/turns.ts";

import { closerArgs } from "./closer.ts";
import { pageSession, PLAIN_PAGE } from "./page-session.ts";
import { forgetVisits, hasVisited } from "./visits.ts";
import { browserWindowClosed } from "./window.ts";

/**
 * One browser profile for every service's sign-in, kept between them: a listener who signed in to one service with Google
 * is already signed in to Google when the next asks, and only confirms it. The profile holds those cookies as any
 * browser's does, so letting go of an account deletes it whole: nothing tells whose Google sign-in is in it.
 */
const SIGN_IN_PROFILE = path.join(homedir(), ".ide-code-walkthrough", "sign-in-browser");
const CLOSER_FOLDER = path.join(homedir(), ".ide-code-walkthrough", "sign-in-closer");
/** Edge signs a new profile in by itself and brings the user's extensions along, which open pages over the sign-in. */
const SIGN_IN_ARGS = [
  `--user-data-dir=${SIGN_IN_PROFILE}`,
  ...PROFILE_ARGS,
  "--disable-sync",
  "--disable-background-mode"
] as const;
/** An ordinary browser with its window off any screen: a site may turn a headless one down. */
const UNSEEN_ARGS = ["--window-position=-32000,-32000", "--window-size=320,240"] as const;

const GIVE_UP_MS = 10 * 60_000;
const DELETE_RETRIES = 10;
const DELETE_DELAY_MS = 250;

const BLANK_PAGE = "about:blank";
const cookiesReplySchema = z.object({ cookies: siteCookiesSchema });

const inTurn = createTurns();

/** How a service is signed in to. */
export interface SignInOptions {
  /** Ends the sign-in at once and closes its window. */
  readonly signal?: AbortSignal | undefined;
  /** Asks who signs in, whomever the browser still knows. Who is signed in now stays so until somebody else is. */
  readonly isAnotherAccount?: boolean | undefined;
}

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

interface SignIn<Result> {
  readonly session: SiteSession;
  /** Asks the service what the sign-in was for; undefined when it knows nobody. */
  readonly read: (session: SiteSession) => Promise<Result | undefined>;
  /** For a site that answers `read` only to a browser: it is asked in the one signed in with, before that closes. */
  readonly isReadInBrowser?: boolean;
}

/**
 * Hands the sign-in the browser holds to `session`, and reads what it was for; undefined when it holds none, and the
 * session is then left as it was.
 */
async function takeOver<Result>({ session, read, isReadInBrowser = false }: SignIn<Result>) {
  const former = await session.cookies();
  let result: Result | undefined;
  const devtools = launchDevtools({
    browser: signInBrowser(),
    args: [...SIGN_IN_ARGS, "--disable-extensions", ...(isReadInBrowser ? UNSEEN_ARGS : HEADLESS_ARGS), BLANK_PAGE]
  });
  try {
    const tab = await openTab({
      devtools,
      url: isReadInBrowser ? `${session.origin}${PLAIN_PAGE}` : BLANK_PAGE
    });
    const reply = await tab.send({
      method: "Network.getCookies",
      params: {
        urls: [session.origin]
      }
    });
    await session.keep(cookiesReplySchema.parse(reply).cookies);
    result = await read(
      isReadInBrowser
        ? await pageSession({
            session,
            tab
          })
        : session
    );
    return result;
  } finally {
    await devtools.close();

    if (result === undefined) {
      await session.keep(former);
    }
  }
}

function deleteProfile() {
  return rm(SIGN_IN_PROFILE, {
    recursive: true,
    force: true,
    maxRetries: DELETE_RETRIES,
    retryDelay: DELETE_DELAY_MS
  });
}

/**
 * Signs in to a service. A sign-in the browser still holds is taken over with no window at all. Otherwise the service's
 * own sign-in opens in an ordinary window, which closes by itself once it reaches an address that starts with
 * `signedInUrl`, or when the listener closes it. That window is not driven in any way (Google turns a sign-in down in a
 * browser that software controls): an extension of our own closes it, or else the browser's history tells where it is.
 * This is the only time a browser runs: all that is asked later is plain HTTPS.
 */
export async function signInInBrowser<Result>({
  url,
  signedInUrl,
  signal,
  isAnotherAccount = false,
  ...signIn
}: SignIn<Result> &
  SignInOptions & {
    readonly url: string;
    /** How an address begins that is only reached signed in. */
    readonly signedInUrl: string;
  }) {
  return inTurn(async () => {
    if (isAnotherAccount) {
      await deleteProfile();
    }

    // Whatever kept it from being taken over, the window is the way to put it right
    const held = existsSync(SIGN_IN_PROFILE) ? await takeOver(signIn).catch(() => {}) : undefined;
    if (held !== undefined) {
      return held;
    }

    const giveUp = AbortSignal.timeout(GIVE_UP_MS);
    await forgetVisits(SIGN_IN_PROFILE);
    const closer = await closerArgs({
      folder: CLOSER_FOLDER,
      signedInUrl
    });
    await browserWindowClosed({
      browser: signInBrowser(),
      args: [...SIGN_IN_ARGS, ...closer, `--app=${url}`],
      isDone: () =>
        hasVisited({
          profile: SIGN_IN_PROFILE,
          url: signedInUrl
        }),
      signal: signal === undefined ? giveUp : AbortSignal.any([signal, giveUp])
    });
    const result = await takeOver(signIn);
    if (result === undefined) {
      throw new Error(translate("voices_sign_in_nobody"));
    }

    return result;
  });
}

/** Lets go of whomever the sign-in browser knows, once no sign-in is using it. */
export function forgetSignIns() {
  return inTurn(deleteProfile);
}
