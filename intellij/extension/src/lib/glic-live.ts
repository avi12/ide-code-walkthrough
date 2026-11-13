import { browser } from "wxt/browser";

import type { BridgeSession } from "./bridge-channel.ts";
import { BridgeFailure, CaptionSpeaker, GLIC_URL, GlicCommand, GlicReport, GlicState } from "./bridge-vocab.ts";
import { ExtensionMessage, extensionMessenger, type StartResult } from "./extension-channel.ts";
import { closeWindow, focusWindow, openLiveWindow } from "./live-window.ts";
import { ClipEvent, isPluginOrigin, LiveState, ReportKind, type View } from "./plugin-api.ts";
import { fetchClip, fetchFrame, fetchSessionState, fetchView, pair, sendReport } from "./plugin-client.ts";
import { freshSession, type Session } from "./session-schema.ts";
import { clearSession, loadSession, loadTabSession, saveSession, updateSession } from "./session.ts";
import { typeText } from "./typing.ts";
import { within } from "./within.ts";
import { zod } from "./zod.ts";

/*
 * The worker: pairs with the plugin, opens the Gemini window, briefs Gemini once, keeps Live
 * running (resume, retry, reload), and carries the plugin's view, pictures and spoken nudges to
 * the bridge and the bridge's state and captions back to the plugin. Ported from interview-prep's
 * gemini-live `glic-live.ts` and `live.ts`, with the IDE in place of the VS Code tab.
 */

const MAX_RESTARTS = 3;
const RESTART_WINDOW_MS = 10 * 60_000;
const CALL_TIMEOUT_MS = 60_000;
const MAX_MISSED_POLLS = 10;
const CLOSE_PAIR_TAB_MS = 1500;

const Text = {
  NOT_THE_PLUGIN: "This page is not the Code Walkthrough plugin",
  PAIRING_REFUSED: "The IDE did not accept this start link: start the voice session again from the IDE",
  ALREADY_STARTING: "Already starting a session",
  WINDOW_FAILED: "Chrome would not open the Gemini window",
  SIGN_IN: "Sign in to Google in the Gemini window, then start the voice session again",
  PAGE_DID_NOT_START: "The Gemini page did not start, try again in a moment",
  LIVE_DID_NOT_START: "Gemini Live did not start (sign in, or you hit a usage limit)",
  LIVE_BROKE: "Gemini Live stopped working",
  NO_TEXT_BOX: "Could not find Gemini's text box",
  TYPING_FAILED: "Could not type the brief into Gemini",
  KEEPS_DROPPING: "Gemini keeps dropping, close its window and start again"
} as const;

const FAILURE_TEXT: Record<BridgeFailure, string> = {
  [BridgeFailure.SIGNED_OUT]: Text.SIGN_IN,
  [BridgeFailure.UNAVAILABLE]: Text.SIGN_IN,
  [BridgeFailure.PAGE_DID_NOT_START]: Text.PAGE_DID_NOT_START,
  [BridgeFailure.LIVE_DID_NOT_START]: Text.LIVE_DID_NOT_START,
  [BridgeFailure.LIVE_BROKE]: Text.LIVE_BROKE
};

const SIGN_IN_FAILURES: ReadonlySet<BridgeFailure> = new Set([BridgeFailure.SIGNED_OUT, BridgeFailure.UNAVAILABLE]);

const STARTED: StartResult = {
  isStarted: true,
  detail: ""
};

const glicStateSchema = zod.enum(GlicState);
const bridgeFailureSchema = zod.enum(BridgeFailure);
const captionSchema = zod.object({
  line: zod.string().max(64),
  speaker: zod.enum(CaptionSpeaker),
  text: zod.string().max(4000),
  isFinal: zod.boolean()
});
const clipRequestSchema = zod.object({ event: zod.enum(ClipEvent) });
const pairRequestSchema = zod.object({
  origin: zod.string(),
  code: zod.string()
});

let starting: Promise<StartResult> | null = null;
let missedPolls = 0;
let cachedView: View | null = null;

function refused(detail: string) {
  return {
    isStarted: false,
    detail
  } satisfies StartResult;
}

async function tell({ state, detail = "" }: { state: LiveState; detail?: string }) {
  const next = await updateSession({
    state,
    detail
  });
  if (next) {
    await sendReport({
      session: next,
      report: {
        kind: ReportKind.STATE,
        state,
        detail
      }
    });
  }
}

function command({ session, name }: { session: Session; name: GlicCommand }) {
  return within({
    timeoutMs: CALL_TIMEOUT_MS,
    promise: extensionMessenger.sendMessage(name, undefined, session.liveTab),
    fallback: null
  });
}

/** Ends the session from this side: the plugin asked for it, or went away. */
async function endSession(session: Session) {
  await clearSession();
  await closeWindow(session.liveWindow);
}

async function replaceSession({
  origin,
  code,
  pairTab
}: {
  origin: string;
  code: string;
  pairTab:
    | {
        id?: number;
        windowId?: number;
      }
    | undefined;
}) {
  if (!isPluginOrigin(origin)) {
    return refused(Text.NOT_THE_PLUGIN);
  }

  const paired = await pair({
    origin,
    code
  });
  if (!paired) {
    return refused(Text.PAIRING_REFUSED);
  }

  const previous = await loadSession();
  if (previous) {
    await endSession(previous);
  }

  const live = await openLiveWindow({
    url: GLIC_URL,
    anchorWindowId: pairTab?.windowId
  });
  if (!live) {
    return refused(Text.WINDOW_FAILED);
  }

  cachedView = null;
  missedPolls = 0;
  const session = freshSession({
    origin,
    token: paired.token,
    run: paired.run,
    title: paired.title,
    brief: paired.brief,
    liveTab: live.tabId,
    liveWindow: live.windowId
  });
  await saveSession(session);
  await sendReport({
    session,
    report: {
      kind: ReportKind.STATE,
      state: LiveState.OPENING,
      detail: ""
    }
  });
  const pairTabId = pairTab?.id;
  if (pairTabId !== undefined) {
    setTimeout(() => browser.tabs.remove(pairTabId).catch(() => {}), CLOSE_PAIR_TAB_MS);
  }

  return STARTED;
}

async function startFromPairing(request: Parameters<typeof replaceSession>[0]) {
  if (starting) {
    return refused(Text.ALREADY_STARTING);
  }

  starting = replaceSession(request);
  try {
    return await starting;
  } finally {
    starting = null;
  }
}

async function briefGemini() {
  const session = await loadSession();
  if (!session?.brief || !session.isBooted) {
    return;
  }

  await updateSession({ brief: "" });
  await tell({ state: LiveState.BRIEFING });
  const isTextBoxReady = await command({
    session,
    name: GlicCommand.BEGIN_TEXT
  });
  if (!isTextBoxReady) {
    return tell({
      state: LiveState.FAILED,
      detail: Text.NO_TEXT_BOX
    });
  }

  try {
    await typeText({
      tabId: session.liveTab,
      text: session.briefing
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return tell({
      state: LiveState.FAILED,
      detail: `${Text.TYPING_FAILED}: ${reason}`
    });
  }
  await command({
    session,
    name: GlicCommand.SUBMIT
  });
  await focusWindow(session.liveWindow);
  await command({
    session,
    name: GlicCommand.START_LIVE
  });
}

async function restart(session: Session) {
  const now = Date.now();
  const restarts = session.restarts.filter(restartedAt => now - restartedAt < RESTART_WINDOW_MS);
  if (restarts.length >= MAX_RESTARTS) {
    await updateSession({ restarts });
    return tell({
      state: LiveState.FAILED,
      detail: Text.KEEPS_DROPPING
    });
  }

  await updateSession({ restarts: [...restarts, now] });
  await tell({ state: LiveState.RECONNECTING });
  await browser.tabs.reload(session.liveTab).catch(() => {});
}

async function fail({ session, failure }: { session: Session; failure: BridgeFailure }) {
  if (failure === BridgeFailure.LIVE_BROKE) {
    return restart(session);
  }

  if (SIGN_IN_FAILURES.has(failure)) {
    await focusWindow(session.liveWindow);
  }

  await tell({
    state: LiveState.FAILED,
    detail: FAILURE_TEXT[failure]
  });
}

async function onBooted(session: Session) {
  await updateSession({ isBooted: true });

  if (session.brief) {
    void briefGemini();
    return;
  }

  await focusWindow(session.liveWindow);
  void command({
    session,
    name: GlicCommand.START_LIVE
  });
}

async function onState({ session, state }: { session: Session; state: GlicState }) {
  if (session.state === LiveState.BRIEFING) {
    return;
  }

  if (state === GlicState.LISTENING) {
    return tell({ state: LiveState.LIVE });
  }

  if (state === GlicState.RESUMING) {
    await focusWindow(session.liveWindow);
    return tell({ state: LiveState.PAUSED });
  }
}

/** The plugin's side of the session for the bridge; ends the session when the plugin stopped it or went away. */
async function pollSession(session: Session) {
  const state = await fetchSessionState(session);
  if (!state) {
    missedPolls++;

    if (missedPolls >= MAX_MISSED_POLLS) {
      await endSession(session);
    }

    return null;
  }

  missedPolls = 0;

  if (!state.isWanted) {
    await endSession(session);
    return null;
  }

  if (state.title !== session.title) {
    await updateSession({ title: state.title });
  }

  if (cachedView?.viewId !== state.viewId) {
    cachedView = (await fetchView(session)) ?? cachedView;
  }

  return {
    viewId: state.viewId,
    title: state.title,
    announcement: state.announcement,
    view: cachedView
  } satisfies BridgeSession | null;
}

async function resetSession() {
  const session = await loadSession();
  if (session) {
    await endSession(session);
  }
}

export function installGlic() {
  extensionMessenger.onMessage(ExtensionMessage.PAIR, ({ data, sender }) => {
    const request = pairRequestSchema.safeParse(data);
    if (!request.success) {
      return refused(Text.NOT_THE_PLUGIN);
    }

    return startFromPairing({
      ...request.data,
      pairTab: sender.tab
    });
  });

  extensionMessenger.onMessage(ExtensionMessage.GLIC_HELLO, async ({ sender }) => {
    const session = await loadTabSession(sender.tab);
    if (!session) {
      return {
        isMine: false,
        title: "",
        url: ""
      };
    }

    await updateSession({
      isBooted: false,
      brief: session.briefing
    });
    return {
      isMine: true,
      title: session.title,
      url: session.origin
    };
  });

  extensionMessenger.onMessage(ExtensionMessage.GLIC_SESSION, async ({ sender }) => {
    const session = await loadTabSession(sender.tab);
    return session ? pollSession(session) : null;
  });

  extensionMessenger.onMessage(ExtensionMessage.GLIC_CAPTURE, async ({ sender }) => {
    const session = await loadTabSession(sender.tab);
    return session ? fetchFrame(session) : null;
  });

  extensionMessenger.onMessage(ExtensionMessage.GLIC_CLIP, async ({ data, sender }) => {
    const request = clipRequestSchema.safeParse(data);
    const session = request.success ? await loadTabSession(sender.tab) : null;
    if (!session || !request.success) {
      return null;
    }

    return fetchClip({
      session,
      event: request.data.event
    });
  });

  extensionMessenger.onMessage(GlicReport.BOOTED, async ({ sender }) => {
    const session = await loadTabSession(sender.tab);
    if (session) {
      await onBooted(session);
    }
  });

  extensionMessenger.onMessage(GlicReport.READY, async ({ sender }) => {
    const session = await loadTabSession(sender.tab);
    if (session) {
      await tell({ state: LiveState.LIVE });
    }
  });

  extensionMessenger.onMessage(GlicReport.STATE, async ({ data, sender }) => {
    const state = glicStateSchema.safeParse(data);
    const session = state.success ? await loadTabSession(sender.tab) : null;
    if (session && state.success) {
      await onState({
        session,
        state: state.data
      });
    }
  });

  extensionMessenger.onMessage(GlicReport.FAILED, async ({ data, sender }) => {
    const failure = bridgeFailureSchema.safeParse(data);
    const session = failure.success ? await loadTabSession(sender.tab) : null;
    if (session && failure.success) {
      await fail({
        session,
        failure: failure.data
      });
    }
  });

  extensionMessenger.onMessage(GlicReport.CAPTION, async ({ data, sender }) => {
    const caption = captionSchema.safeParse(data);
    const session = caption.success ? await loadTabSession(sender.tab) : null;
    if (session && caption.success) {
      await sendReport({
        session,
        report: {
          kind: ReportKind.CAPTION,
          ...caption.data
        }
      });
    }
  });

  browser.windows.onRemoved.addListener(async windowId => {
    const session = await loadSession();
    if (session?.liveWindow !== windowId) {
      return;
    }

    await clearSession();
    await sendReport({
      session,
      report: {
        kind: ReportKind.CLOSED
      }
    });
  });

  browser.runtime.onStartup.addListener(resetSession);
  browser.runtime.onInstalled.addListener(resetSession);
}
