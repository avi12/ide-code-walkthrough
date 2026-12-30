import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import { translate } from "@/shared/src/i18n/index.ts";
import { createSharedTurns } from "@/shared/src/node/turns/shared-turns.ts";

import { browserFolder, everyBrowserFolder, findBrowser } from "./browser.ts";
import type { BrowserLaunch } from "./devtools.ts";
import { closerArgs } from "./window/closer.ts";
import { forgetVisits, hasVisited } from "./window/visits.ts";
import { browserWindowClosed } from "./window/window.ts";

export const PROFILE_ARGS = ["--no-first-run", "--no-default-browser-check", "--disable-background-mode"] as const;

const CLOSER_FOLDER = "sign-in-closer";
const GIVE_UP_MS = 10 * 60_000;
const DELETE_RETRIES = 10;
const DELETE_DELAY_MS = 250;

/** A service's own sign-in, as a window shows it. */
export interface SignInPage {
  readonly url: string;
  /** How an address begins that is only reached signed in. */
  readonly signedInUrl: string;
}

/**
 * A browser profile of our own, which holds who signed in as any browser's does. It takes one browser at a time, so
 * whatever opens one on it does so `inTurn`, which holds in every IDE.
 */
export function createSignInProfile({ name, args = [] }: { name: string; args?: readonly string[] }) {
  function place() {
    const home = homedir();
    const browser = findBrowser({
      platform: process.platform,
      environment: process.env,
      home
    });
    if (browser === undefined) {
      throw new Error(translate("sign_in_no_browser"));
    }

    const folder = browserFolder({
      browser,
      home
    });
    return {
      browser,
      folder,
      profile: path.join(folder, name)
    };
  }

  /** The installed browser, on this profile. */
  function launch() {
    const { browser, profile } = place();
    return {
      browser,
      args: [`--user-data-dir=${profile}`, ...PROFILE_ARGS, ...args]
    } satisfies BrowserLaunch;
  }

  return {
    inTurn: createSharedTurns(name),
    launch,
    /** Whether anybody can be signed in to it yet. */
    exists() {
      return existsSync(place().profile);
    },
    /**
     * Opens a sign-in in an ordinary window, which closes by itself once it reaches `signedInUrl`, or when the user
     * closes it; resolves then. The window is not driven in any way (Google turns a sign-in down in a browser that
     * software controls): an extension of our own closes it, or else the browser's history tells where it is.
     */
    async signIn({ url, signedInUrl, signal }: SignInPage & { signal?: AbortSignal | undefined }) {
      const { folder, profile } = place();
      const { browser, args: launchArgs } = launch();
      const giveUp = AbortSignal.timeout(GIVE_UP_MS);
      await forgetVisits(profile);
      const closer = await closerArgs({
        folder: path.join(folder, CLOSER_FOLDER),
        signedInUrl
      });
      await browserWindowClosed({
        browser,
        args: [...launchArgs, ...closer, `--app=${url}`],
        isDone: () =>
          hasVisited({
            profile,
            url: signedInUrl
          }),
        signal: signal === undefined ? giveUp : AbortSignal.any([signal, giveUp])
      });
    },
    /** Of every browser that was ever signed in with, not only of the one found now. */
    async delete() {
      for (const folder of everyBrowserFolder(homedir())) {
        await rm(path.join(folder, name), {
          recursive: true,
          force: true,
          maxRetries: DELETE_RETRIES,
          retryDelay: DELETE_DELAY_MS
        });
      }
    }
  };
}
