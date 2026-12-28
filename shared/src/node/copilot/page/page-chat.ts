import operatingSystem from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { z } from "zod";

// One message asked on the real copilot.com page, in a hidden browser with a profile of its own, as PADE does in a
// hidden web view. The page passes the service's bot check; the reply is read off its chat hub socket.
import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import type { HubOutcome } from "@/shared/src/node/copilot/hub/hub-protocol.ts";
import { hubFailure, HubFrameKind, hubFrames, HubOutcomeKind } from "@/shared/src/node/copilot/hub/hub-protocol.ts";
import { createTurns } from "@/shared/src/node/turns.ts";

import { findCopilotBrowser } from "./browser.ts";
import { launchDevtools, openBrowserWindow } from "./devtools.ts";
import type { BrowserLaunch, Devtools, DevtoolsEvent } from "./devtools.ts";
import { PageState, PRESS_SEND, READ_PAGE_STATE } from "./page-script.ts";
import { HEADLESS_ARGS, openTab, PROFILE_ARGS } from "./tab.ts";

const CHAT_PAGE = "https://copilot.com/chat";
const CHAT_HUB_PATH = "/m365Copilot/Chathub/";
/** How long a page load, its sign-in and the reply may take together. */
const CHAT_TIMEOUT_MS = 60_000;
const STEP_MS = 500;
/** A signed-in page passes through the sign-in host on its way, so only a page that stays signed out counts. */
const SIGNED_OUT_STEPS = 20;
/** Lets Edge sign the page in with the account Windows uses. */
const WINDOWS_SIGN_IN_ARG = "--enable-features=msSingleSignOnOSForPrimaryAccountIsShared";

export const NEEDS_BROWSER = "Microsoft Copilot needs Microsoft Edge, Google Chrome, Chromium or Brave installed";
export const NEEDS_SIGN_IN =
  "Sign in to your personal Microsoft account in the browser window that just opened, close it, then ask again";
const NO_REPLY = "Microsoft Copilot's page gave no reply";
const NOT_READY =
  "Microsoft Copilot's page did not get ready. If its sign-in window is still open, close it, then ask again";

const socketSchema = z.object({
  requestId: z.string(),
  url: z.string()
});
const frameSchema = z.object({
  requestId: z.string(),
  response: z.object({ payloadData: z.string() })
});

export type PageChat = (request: { prompt: string; signal: AbortSignal }) => Promise<HubOutcome>;

export interface PageChatOptions {
  readonly platform?: string;
  readonly environment?: Readonly<Record<string, string | undefined>>;
  readonly home?: string;
  readonly exists?: (file: string) => boolean;
  readonly launch?: (launch: BrowserLaunch) => Devtools;
  readonly openWindow?: (launch: BrowserLaunch) => void;
  readonly url?: string;
  readonly timeoutMs?: number;
  readonly stepMs?: number;
}

interface TabRequest {
  readonly devtools: Devtools;
  readonly prompt: string;
  readonly signal: AbortSignal;
  readonly url: string;
  readonly timeoutMs: number;
  readonly stepMs: number;
}

interface SignedOut {
  readonly kind: typeof PageState.SIGNED_OUT;
}

/** Keeps what the chat hub socket says: the call's result, or why it ended without one. */
function hubListener(onOutcome: (outcome: HubOutcome) => void) {
  const hubSockets = new Set<string>();
  return ({ method, params }: DevtoolsEvent) => {
    if (method === "Network.webSocketCreated") {
      const socket = socketSchema.safeParse(params).data;
      if (socket?.url.includes(CHAT_HUB_PATH)) {
        hubSockets.add(socket.requestId);
      }

      return;
    }

    if (method !== "Network.webSocketFrameReceived") {
      return;
    }

    const frame = frameSchema.safeParse(params).data;
    if (frame === undefined || !hubSockets.has(frame.requestId)) {
      return;
    }

    for (const item of hubFrames(frame.response.payloadData)) {
      if (item.kind === HubFrameKind.RESULT) {
        onOutcome(item.outcome);
      } else if (item.kind === HubFrameKind.ENDED) {
        onOutcome(hubFailure(item.reason));
      }
    }
  };
}

/** Types the prompt into the page, presses Send and waits for the hub's result. */
async function askOnTab({ devtools, prompt, signal, url, timeoutMs, stepMs }: TabRequest) {
  let outcome: HubOutcome | undefined;
  devtools.onEvent(
    hubListener(heard => {
      outcome ??= heard;
    })
  );
  const tab = await openTab({
    devtools,
    url
  });

  const deadline = Date.now() + timeoutMs;
  let isSent = false;
  let signedOutSteps = 0;
  while (Date.now() < deadline) {
    if (signal.aborted) {
      return { kind: HubOutcomeKind.CANCELLED } satisfies HubOutcome;
    }

    if (outcome !== undefined) {
      return outcome;
    }

    await sleep(stepMs);

    if (isSent) {
      continue;
    }

    const state = await tab.evaluate(READ_PAGE_STATE);
    signedOutSteps = state === PageState.SIGNED_OUT ? signedOutSteps + 1 : 0;

    if (signedOutSteps >= SIGNED_OUT_STEPS) {
      return { kind: PageState.SIGNED_OUT } satisfies SignedOut;
    }

    if (state === PageState.SPENT) {
      return {
        kind: HubOutcomeKind.ALLOWANCE_SPENT,
        resetAt: undefined
      } satisfies HubOutcome;
    }

    if (state === PageState.EMPTY) {
      // The editor drops line breaks, which would glue the words around them
      await tab.send({
        method: "Input.insertText",
        params: {
          text: prompt.replace(/\s*\n\s*/g, " ")
        }
      });
    } else if (state === PageState.READY) {
      isSent = true;
      await tab.evaluate(PRESS_SEND);
    }
  }

  return outcome ?? hubFailure(isSent ? NO_REPLY : NOT_READY);
}

/** Asks on the page, one message at a time: a profile takes only one browser. */
export function createPageChat({
  platform = process.platform,
  environment = process.env,
  home = operatingSystem.homedir(),
  exists,
  launch = launchDevtools,
  openWindow = openBrowserWindow,
  url = CHAT_PAGE,
  timeoutMs = CHAT_TIMEOUT_MS,
  stepMs = STEP_MS
}: PageChatOptions = {}) {
  const inTurn = createTurns();

  async function ask({ prompt, signal }: Parameters<PageChat>[0]) {
    if (signal.aborted) {
      return { kind: HubOutcomeKind.CANCELLED } satisfies HubOutcome;
    }

    const browser = findCopilotBrowser({
      platform,
      environment,
      home,
      ...(exists && {
        exists
      })
    });
    if (browser === undefined) {
      return hubFailure(NEEDS_BROWSER);
    }

    const profileArgs = [
      `--user-data-dir=${path.join(home, ".ide-code-walkthrough", "copilot-browser")}`,
      ...PROFILE_ARGS,
      ...(platform === NodePlatform.WINDOWS ? [WINDOWS_SIGN_IN_ARG] : [])
    ];
    let outcome: Awaited<ReturnType<typeof askOnTab>>;
    try {
      const devtools = launch({
        browser,
        args: [...HEADLESS_ARGS, ...profileArgs]
      });
      try {
        outcome = await askOnTab({
          devtools,
          prompt,
          signal,
          url,
          timeoutMs,
          stepMs
        });
      } finally {
        await devtools.close();
      }
    } catch (error) {
      return hubFailure(`${NOT_READY} (${error instanceof Error ? error.message : "the browser failed"})`);
    }

    if (outcome.kind !== PageState.SIGNED_OUT) {
      return outcome;
    }

    openWindow({
      browser,
      args: [...profileArgs, url]
    });
    return hubFailure(NEEDS_SIGN_IN);
  }

  return (request => inTurn(() => ask(request))) satisfies PageChat;
}
