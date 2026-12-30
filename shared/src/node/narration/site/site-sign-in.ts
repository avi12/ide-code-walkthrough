import { z } from "zod";

import { translate } from "@/shared/src/i18n/index.ts";
import { launchDevtools } from "@/shared/src/node/browser/devtools.ts";
import { createSignInProfile } from "@/shared/src/node/browser/sign-in-profile.ts";
import type { SignInPage } from "@/shared/src/node/browser/sign-in-profile.ts";
import { BLANK_PAGE, HEADLESS_ARGS, openTab, UNSEEN_ARGS } from "@/shared/src/node/browser/tab.ts";
import { siteCookiesSchema } from "@/shared/src/node/narration/site/site-session.ts";
import type { SiteSession } from "@/shared/src/node/narration/site/site-session.ts";

import { pageSession, PLAIN_PAGE } from "./page-session.ts";

const cookiesReplySchema = z.object({ cookies: siteCookiesSchema });

/** How a service is signed in to. */
export interface SignInOptions {
  /** Ends the sign-in at once and closes its window. */
  readonly signal?: AbortSignal | undefined;
  /** Asks who signs in, whomever the browser still knows. Who is signed in now stays so until somebody else is. */
  readonly isAnotherAccount?: boolean | undefined;
}

/**
 * One profile for every service's sign-in, kept between them: a listener who signed in to one service with Google is
 * already signed in to Google when the next asks, and only confirms it. Letting go of an account deletes it whole:
 * nothing tells whose Google sign-in is in it.
 */
const profile = createSignInProfile({
  name: "sign-in-browser",
  // Edge signs a new profile in by itself and brings the user's extensions along, which open pages over the sign-in
  args: ["--disable-sync"]
});

/** The session a sign-in is for, and what is asked of the service with it. */
export interface SignIn<Result> {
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
  const { browser, args } = profile.launch();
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
      read,
      ...(isReadInBrowser
        ? {
            openAsker: () =>
              pageSession({
                session,
                tab
              })
          }
        : {})
    });
  } finally {
    await devtools.close();
  }
}

/**
 * Signs in to a service. A sign-in the browser still holds is taken over with no window at all; otherwise the service's
 * own sign-in opens in one. This is the only time a browser runs: all that is asked later is plain HTTPS.
 */
export async function signInInBrowser<Result>({
  url,
  signedInUrl,
  signal,
  isAnotherAccount = false,
  ...signIn
}: SignIn<Result> & SignInOptions & SignInPage) {
  async function run() {
    if (isAnotherAccount) {
      await profile.delete();
    }

    // Whatever kept it from being taken over, the window is the way to put it right
    const held = profile.exists() ? await takeOver(signIn).catch(() => {}) : undefined;
    if (held !== undefined) {
      return held;
    }

    await profile.signIn({
      url,
      signedInUrl,
      signal
    });
    const result = await takeOver(signIn);
    if (result === undefined) {
      throw new Error(translate("sign_in_nobody"));
    }

    return result;
  }

  return profile.inTurn({
    run,
    signal
  });
}

/** Lets go of whomever the sign-in browser knows, once no sign-in is using it. */
export function forgetSignIns() {
  return profile.inTurn({ run: profile.delete });
}
