import { homedir } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";

import { findCopilotBrowser } from "@/shared/src/node/copilot/page/browser.ts";
import { launchDevtools } from "@/shared/src/node/copilot/page/devtools.ts";
import type { Devtools } from "@/shared/src/node/copilot/page/devtools.ts";
import { copilotProfileArgs, inCopilotProfile } from "@/shared/src/node/copilot/page/profile.ts";
import { BLANK_PAGE, HEADLESS_ARGS, openTab } from "@/shared/src/node/copilot/page/tab.ts";

const TIMEOUT_MS = 20_000;
const STEP_MS = 200;

export interface CodeRequest {
  /** Microsoft's sign-in, asked to answer at once. */
  readonly url: string;
  /** The page it answers on, with the code in its address. */
  readonly redirectUrl: string;
  readonly signal: AbortSignal;
}

/** The code in the address the sign-in ends on; undefined when it ends without one. */
async function codeOnTab({ devtools, request }: { devtools: Devtools; request: CodeRequest }) {
  const { url, redirectUrl, signal } = request;
  const tab = await openTab({
    devtools,
    url,
    isOpenlyHeadless: true
  });
  while (!signal.aborted) {
    const address = await tab.evaluate("location.href");
    if (typeof address === "string" && address.startsWith(redirectUrl)) {
      return new URL(address).searchParams.get("code") ?? undefined;
    }

    await sleep(STEP_MS);
  }
  return undefined;
}

/**
 * The code Microsoft's sign-in server gives for the account Copilot's own page is signed in to, from a browser nobody
 * sees; undefined when that is nobody.
 */
export function askAuthorizationCode(request: CodeRequest) {
  async function ask() {
    const machine = {
      platform: process.platform,
      home: homedir()
    };
    const browser = findCopilotBrowser({
      ...machine,
      environment: process.env
    });
    if (browser === undefined) {
      return undefined;
    }

    const devtools = launchDevtools({
      browser,
      args: [
        ...HEADLESS_ARGS,
        ...copilotProfileArgs({
          ...machine,
          browser
        }),
        BLANK_PAGE
      ]
    });
    // Also ends a browser that answers nothing: closing it fails whatever still waits for it
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(TIMEOUT_MS)]);
    const isOver = new Promise<undefined>(resolve => {
      signal.addEventListener("abort", () => resolve(undefined), { once: true });
    });
    try {
      return await Promise.race([
        codeOnTab({
          devtools,
          request: {
            ...request,
            signal
          }
        }),
        isOver
      ]);
    } finally {
      await devtools.close();
    }
  }

  return inCopilotProfile({
    run: ask,
    signal: request.signal
  });
}
