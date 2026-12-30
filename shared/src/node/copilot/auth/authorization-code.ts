import { setTimeout as sleep } from "node:timers/promises";

import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { launchDevtools } from "@/shared/src/node/browser/devtools.ts";
import type { Devtools } from "@/shared/src/node/browser/devtools.ts";
import { createSignInProfile } from "@/shared/src/node/browser/sign-in-profile.ts";
import type { SignInPage } from "@/shared/src/node/browser/sign-in-profile.ts";
import { BLANK_PAGE, HEADLESS_ARGS, openTab } from "@/shared/src/node/browser/tab.ts";

const TIMEOUT_MS = 20_000;
const STEP_MS = 200;

const profile = createSignInProfile({
  name: "copilot-browser",
  // Lets Edge sign in with the account Windows uses
  args: process.platform === NodePlatform.WINDOWS ? ["--enable-features=msSingleSignOnOSForPrimaryAccountIsShared"] : []
});

/** Microsoft's sign-in; `signedInUrl` is the page it answers on, with the code in its address. */
export interface CodeRequest extends SignInPage {
  readonly signal: AbortSignal;
}

/** The code in the address the sign-in ends on; undefined when it ends without one. */
async function codeOnTab({ devtools, request }: { devtools: Devtools; request: CodeRequest }) {
  const tab = await openTab({
    devtools,
    url: request.url
  });
  async function address() {
    return String(await tab.evaluate("location.href"));
  }

  let current = await address();
  while (!current.startsWith(request.signedInUrl)) {
    await sleep(STEP_MS);
    current = await address();
  }
  return new URL(current).searchParams.get("code") ?? undefined;
}

/**
 * The code Microsoft's sign-in server gives, when it is asked to answer at once, for the account our browser profile is
 * signed in to; undefined when that is nobody. The browser is one nobody sees.
 */
export function askAuthorizationCode(request: CodeRequest) {
  async function ask() {
    const { browser, args } = profile.launch();
    const devtools = launchDevtools({
      browser,
      args: [...HEADLESS_ARGS, ...args, BLANK_PAGE]
    });
    // Closing the browser fails whatever still waits for it, also when it answers nothing
    AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT_MS)]).addEventListener(
      "abort",
      () => {
        void devtools.close();
      },
      { once: true }
    );
    try {
      return await codeOnTab({
        devtools,
        request
      });
    } catch (error) {
      throw new Error(translate("sign_in_site_silent"), { cause: error });
    } finally {
      await devtools.close();
    }
  }

  return profile.inTurn({
    run: ask,
    signal: request.signal
  });
}

/** Microsoft's own sign-in in a window; resolves once that is closed, whoever signed in. */
export function openSignIn(request: CodeRequest) {
  return profile.inTurn({
    run: () => profile.signIn(request),
    signal: request.signal
  });
}
