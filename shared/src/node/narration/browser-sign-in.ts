import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import { translate } from "@/shared/src/i18n/index.ts";
import { findCopilotBrowser } from "@/shared/src/node/copilot/page/browser.ts";
import { browserWindowClosed, launchDevtools } from "@/shared/src/node/copilot/page/devtools.ts";
import type { Devtools } from "@/shared/src/node/copilot/page/devtools.ts";
import { PROFILE_ARGS } from "@/shared/src/node/copilot/page/tab.ts";
import { forgetVisits, hasVisited } from "@/shared/src/node/copilot/page/visits.ts";
import { createTurns } from "@/shared/src/node/turns.ts";

/**
 * One browser profile for every service's sign-in, kept between them: a listener who signed in to one service with Google
 * is already signed in to Google when the next asks, and only confirms it. The profile holds those cookies as any
 * browser's does, so `forgetSignIns` deletes it.
 */
const SIGN_IN_PROFILE = path.join(homedir(), ".ide-code-walkthrough", "sign-in-browser");
/** Edge signs a new profile in by itself and brings the user's extensions along, which open pages over the sign-in. */
/**
 * A real browser, not a headless one, so a site that turns a headless browser down (claude.ai with a Cloudflare check)
 * answers it. Its window is put far off any screen, since nobody is to see it and it holds nothing a window would show.
 */
const UNSEEN_ARGS = ["--window-position=-32000,-32000", "--window-size=320,240"] as const;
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

/** Reads what a service needs with the signed-in profile; undefined when nobody is signed in to it. */
export type ReadSignedIn<Result> = (devtools: Devtools) => Promise<Result | undefined>;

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

/** How long the unseen browser is kept ready after a read, before it is closed, so a burst of reads shares one. */
const IDLE_CLOSE_MS = 60_000;

/** The one unseen browser, kept alive between reads: a play reuses it instead of starting a browser each time. */
let openBrowser: Devtools | undefined;
let idleClose: ReturnType<typeof setTimeout> | undefined;

function stopIdleClose() {
  if (idleClose !== undefined) {
    clearTimeout(idleClose);
    idleClose = undefined;
  }
}

/** Closes the kept browser now; the next read starts a fresh one, so cookies a sign-in saved are picked up. */
async function closeOpenBrowser() {
  stopIdleClose();
  const closing = openBrowser;
  openBrowser = undefined;
  // Closed through the browser, which lets it save the cookies the next one starts from
  await closing?.close();
}

function keepReady() {
  stopIdleClose();
  idleClose = setTimeout(() => {
    inTurn(closeOpenBrowser).catch(() => undefined);
  }, IDLE_CLOSE_MS);
  idleClose.unref();
}

/** Runs `read` in a browser nobody sees, on the profile the sign-ins are kept in; the browser is reused across reads. */
export function readSignedIn<Result>(read: ReadSignedIn<Result>) {
  return inTurn(async () => {
    stopIdleClose();
    openBrowser ??= launchDevtools({
      browser: signInBrowser(),
      args: [...SIGN_IN_ARGS, ...UNSEEN_ARGS, "about:blank"]
    });
    try {
      return await read(openBrowser);
    } catch (error) {
      // The browser may be why it failed (closed or died), so the next read starts a fresh one
      await closeOpenBrowser();
      throw error;
    } finally {
      if (openBrowser !== undefined) {
        keepReady();
      }
    }
  });
}

/**
 * Opens a service's own sign-in in an ordinary window, which closes by itself once it has been on a page that starts
 * with `signedInUrl`, or when the listener closes it, and then reads what it was for. The window is not driven in any
 * way (Google turns a sign-in down in a browser that software controls): the browser's own history tells where it is.
 */
export async function signInInBrowser<Result>({
  url,
  signedInUrl,
  read,
  signal
}: {
  url: string;
  /** How the address of a page begins that is only reached signed in. */
  signedInUrl: string;
  read: ReadSignedIn<Result>;
  signal?: AbortSignal | undefined;
}) {
  const giveUp = AbortSignal.timeout(GIVE_UP_MS);
  await inTurn(async () => {
    // Free the profile for the sign-in window, and drop the kept reader so the read after picks up the new cookies
    await closeOpenBrowser();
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
  });
  const result = await readSignedIn(read);
  if (result === undefined) {
    throw new Error(translate("voices_sign_in_nobody"));
  }

  return result;
}

/** Signs out of every service's browser at once: the profile, and so Google's cookies in it, is deleted. */
export function forgetSignIns() {
  return inTurn(async () => {
    // The kept browser holds the profile open, so close it before the files are deleted
    await closeOpenBrowser();
    return rm(SIGN_IN_PROFILE, {
      recursive: true,
      force: true,
      maxRetries: DELETE_RETRIES,
      retryDelay: DELETE_DELAY_MS
    });
  });
}
