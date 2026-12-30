import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import { z } from "zod";

import { translate } from "@/shared/src/i18n/index.ts";
import { browserFolder, everyBrowserFolder, findCopilotBrowser } from "@/shared/src/node/browser/browser.ts";
import { launchDevtools } from "@/shared/src/node/browser/devtools.ts";
import { BLANK_PAGE, HEADLESS_ARGS, openTab, PROFILE_ARGS, UNSEEN_ARGS } from "@/shared/src/node/browser/tab.ts";
import { closerArgs } from "@/shared/src/node/browser/window/closer.ts";
import { forgetVisits, hasVisited } from "@/shared/src/node/browser/window/visits.ts";
import { browserWindowClosed } from "@/shared/src/node/browser/window/window.ts";
import { siteCookiesSchema } from "@/shared/src/node/narration/site/site-session.ts";
import type { SiteSession } from "@/shared/src/node/narration/site/site-session.ts";
import { createSharedTurns } from "@/shared/src/node/turns/shared-turns.ts";

import { pageSession, PLAIN_PAGE } from "./page-session.ts";

/** Edge signs a new profile in by itself and brings the user's extensions along, which open pages over the sign-in. */
const SIGN_IN_ARGS = [...PROFILE_ARGS, "--disable-sync", "--disable-background-mode"] as const;

const GIVE_UP_MS = 10 * 60_000;
const PROFILE_FOLDER = "sign-in-browser";
const DELETE_RETRIES = 10;
const DELETE_DELAY_MS = 250;

const cookiesReplySchema = z.object({ cookies: siteCookiesSchema });

/** In every IDE: a profile takes only one browser at a time. */
const inTurn = createSharedTurns(PROFILE_FOLDER);

/** How a service is signed in to. */
export interface SignInOptions {
  /** Ends the sign-in at once and closes its window. */
  readonly signal?: AbortSignal | undefined;
  /** Asks who signs in, whomever the browser still knows. Who is signed in now stays so until somebody else is. */
  readonly isAnotherAccount?: boolean | undefined;
}

/**
 * The browser to sign in with, and one profile of it for every service's sign-in, kept between them: a listener who signed
 * in to one service with Google is already signed in to Google when the next asks, and only confirms it. The profile holds
 * those cookies as any browser's does, so letting go of an account deletes it whole: nothing tells whose Google sign-in is
 * in it.
 */
function findSignInBrowser() {
  const home = homedir();
  const browser = findCopilotBrowser({
    platform: process.platform,
    environment: process.env,
    home
  });
  const folder = browserFolder({
    browser,
    home
  });
  return {
    browser,
    profile: path.join(folder, PROFILE_FOLDER),
    closerFolder: path.join(folder, "sign-in-closer")
  };
}

function signInBrowser() {
  const { browser, profile, closerFolder } = findSignInBrowser();
  if (browser === undefined) {
    throw new Error(translate("voices_sign_in_no_browser"));
  }

  return {
    browser,
    profile,
    closerFolder,
    args: [`--user-data-dir=${profile}`, ...SIGN_IN_ARGS]
  };
}

interface SignIn<Result> {
  readonly session: SiteSession;
  /** Asks the service what the sign-in was for; undefined when it knows nobody. */
  readonly read: (session: SiteSession) => Promise<Result | undefined>;
  /**
   * For a site that answers `read` only to a browser: it is asked in the one signed in with, as the last step of that. A
   * page nobody sees is enough, but not a headless browser, which such a site turns down.
   */
  readonly isReadInBrowser?: boolean;
}

/**
 * Hands the sign-in the browser holds to `session`, and reads what it was for; undefined when it holds none, and the
 * session then stays as it was.
 */
async function takeOver<Result>({ session, read, isReadInBrowser = false }: SignIn<Result>) {
  const { browser, args } = signInBrowser();
  const devtools = launchDevtools({
    browser,
    args: [...args, "--disable-extensions", ...(isReadInBrowser ? UNSEEN_ARGS : [...HEADLESS_ARGS, BLANK_PAGE])]
  });
  try {
    const tab = await openTab({
      devtools,
      isUnseen: isReadInBrowser,
      url: isReadInBrowser ? `${session.origin}${PLAIN_PAGE}` : BLANK_PAGE
    });
    const reply = await tab.send({
      method: "Network.getCookies",
      params: {
        urls: [session.origin]
      }
    });
    return await session.adopt({
      cookies: cookiesReplySchema.parse(reply).cookies,
      read: async () =>
        read(
          isReadInBrowser
            ? await pageSession({
                session,
                tab
              })
            : session
        )
    });
  } finally {
    await devtools.close();
  }
}

/** Of every browser that was ever signed in with, not only of the one found now. */
async function deleteProfiles() {
  for (const folder of everyBrowserFolder(homedir())) {
    await rm(path.join(folder, PROFILE_FOLDER), {
      recursive: true,
      force: true,
      maxRetries: DELETE_RETRIES,
      retryDelay: DELETE_DELAY_MS
    });
  }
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
  async function run() {
    if (isAnotherAccount) {
      await deleteProfiles();
    }

    const { browser, profile, closerFolder, args } = signInBrowser();
    // Whatever kept it from being taken over, the window is the way to put it right
    const held = existsSync(profile) ? await takeOver(signIn).catch(() => {}) : undefined;
    if (held !== undefined) {
      return held;
    }

    const giveUp = AbortSignal.timeout(GIVE_UP_MS);
    await forgetVisits(profile);
    const closer = await closerArgs({
      folder: closerFolder,
      signedInUrl
    });
    await browserWindowClosed({
      browser,
      args: [...args, ...closer, `--app=${url}`],
      isDone: () =>
        hasVisited({
          profile,
          url: signedInUrl
        }),
      signal: signal === undefined ? giveUp : AbortSignal.any([signal, giveUp])
    });
    const result = await takeOver(signIn);
    if (result === undefined) {
      throw new Error(translate("voices_sign_in_nobody"));
    }

    return result;
  }

  return inTurn({
    run,
    signal
  });
}

/** Lets go of whomever the sign-in browser knows, once no sign-in is using it. */
export function forgetSignIns() {
  return inTurn({ run: deleteProfiles });
}
