import type { ChatTurn, VoiceName, WalkthroughStep } from "@/shared/src/model.ts";

import type { GlicBridge, GlicClient, PairingDetails } from "./bridge.ts";
import { briefFor, nudgeText } from "./brief.ts";
import type { BriefBase } from "./brief.ts";
import { codePicture } from "./code-image.ts";
import { newRunId } from "./ids.ts";
import type { RunId } from "./ids.ts";
import type {
  Announcement,
  BridgeReport,
  CaptionReport,
  ClipEvent,
  GlicView,
  Picture,
  SessionState
} from "./protocol.ts";
import { applyCaptionReport } from "./scraped-captions.ts";
import type { LineCaption } from "./scraped-captions.ts";
import { buildView, stepOnScreen, viewTitle } from "./view.ts";
import type { CodeLine, ViewSnapshot } from "./view.ts";
import { IDLE_VOICE, isVoiceActive } from "./vocabulary.ts";
import type { LiveLanguage, VoiceCommand, VoiceState, VoiceStatus } from "./vocabulary.ts";
import { parseCues } from "./voice-cues.ts";

const WAITING_FOR_EXTENSION =
  "Waiting for the Chrome extension. The page that opened in your browser shows how to install it.";
const TAKEN_OVER = "Another window started a voice session";
const LIVE_FAILED = "Gemini Live failed";
const PAIRING_HINT_MS = 15_000;

/** What the engine needs from its host: the session, the editor, narration and the way to act on a cue. */
export interface GlicEnginePorts {
  readonly bridge: GlicBridge;
  snapshot(): ViewSnapshot;
  /** Calls `listener` on every change of the session; returns the function that stops it. */
  subscribe(listener: (snapshot: ViewSnapshot) => void): () => void;
  /** The step's lines with their numbers, read from the document (unsaved edits included). */
  stepCode(step: WalkthroughStep): Promise<readonly CodeLine[] | undefined>;
  /** The spoken text as MP3, or undefined when narration is off or failed. */
  speak(text: string, voice: VoiceName): Promise<Uint8Array | undefined>;
  language(): LiveLanguage;
  readonly briefBase: BriefBase;
  /** Acts on a cue Gemini spoke, the way the walkthrough's own UI would. */
  runCommand(command: Exclude<VoiceCommand, { kind: "endVoiceSession" }>): Promise<unknown>;
  /** Opens the pairing page in the default browser. */
  openExternal(url: string): PromiseLike<unknown>;
  warn(message: string): void;
  log(message: string): void;
  readonly hintDelayMs?: number;
}

/** The newest agent turn in `after` that was not in `before`: an answer that just arrived. */
export const newAgentTurn = (before: ViewSnapshot, after: ViewSnapshot): ChatTurn | undefined => {
  const known = new Set(before.turns.map(turn => turn.id));
  return after.turns.findLast(turn => turn.role === "agent" && !known.has(turn.id));
};

/** While Live is up, a growing Gemini line means Gemini is speaking; anything else means it listens. */
const speakingState = (state: VoiceState, report: CaptionReport): VoiceState => {
  const isLive = state === "LISTENING" || state === "SPEAKING";
  if (!isLive) {
    return state;
  }

  return report.speaker === "gemini" && !report.isFinal ? "SPEAKING" : "LISTENING";
};

/**
 * The subscription engine: Gemini Live runs in the user's own Chrome, in Gemini's web client, hosted by the Code
 * Walkthrough extension. `start` opens the pairing page in the default browser; the extension pairs through the
 * bridge, opens the Gemini window, briefs Gemini and then polls this engine for the view, pictures and spoken
 * nudges, and reports Live's state and captions. Gemini acts by saying the cues of `VOICE_CUES`, read from its captions.
 */
export class GlicVoiceEngine implements GlicClient {
  readonly #ports: GlicEnginePorts;
  readonly #listeners = new Set<(status: VoiceStatus) => void>();
  readonly #handledLines = new Set<string>();
  readonly #unsubscribe: () => void;
  #status: VoiceStatus = IDLE_VOICE;
  #run: RunId | undefined;
  #isPaired = false;
  #lines: readonly LineCaption[] = [];
  #announcement: Announcement | undefined;
  #previous: ViewSnapshot;
  #hint: ReturnType<typeof setTimeout> | undefined;

  constructor(ports: GlicEnginePorts) {
    this.#ports = ports;
    this.#previous = ports.snapshot();
    this.#unsubscribe = ports.subscribe(snapshot => {
      this.#onSnapshot(snapshot);
    });
  }

  get current(): VoiceStatus {
    return this.#status;
  }

  onChange(listener: (status: VoiceStatus) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Does nothing while a conversation is already active. */
  async start(): Promise<void> {
    if (isVoiceActive(this.#status.state)) {
      return;
    }

    const run = newRunId();
    this.#run = run;
    this.#isPaired = false;
    this.#lines = [];
    this.#handledLines.clear();
    this.#announcement = undefined;
    this.#previous = this.#ports.snapshot();
    this.#set({
      state: "CONNECTING",
      captions: [],
      error: null
    });
    const started = await this.#ports.bridge.attach(this, run);
    if (started.kind === "failed") {
      this.#fail(run, started.reason);
      return;
    }

    try {
      await this.#ports.openExternal(started.url);
    } catch (error) {
      this.#fail(run, `Could not open the browser: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    this.#hint = setTimeout(() => {
      this.#changeIfCurrent(run, status =>
        this.#isPaired
          ? status
          : {
              ...status,
              error: WAITING_FOR_EXTENSION
            }
      );
    }, this.#ports.hintDelayMs ?? PAIRING_HINT_MS);
  }

  stop(): void {
    this.#end({
      ...this.#status,
      state: "IDLE",
      error: null
    });
  }

  dispose(): void {
    this.#unsubscribe();
    this.#clearHint();
    this.#run = undefined;
    this.#ports.bridge.detach(this);
    this.#listeners.clear();
  }

  pairingFor(run: RunId): PairingDetails | undefined {
    const isCurrent = this.#changeIfCurrent(run, status => {
      this.#isPaired = true;
      return {
        ...status,
        error: null
      };
    });
    return isCurrent
      ? {
          title: viewTitle(this.#ports.snapshot()),
          brief: briefFor(this.#ports.language(), this.#ports.briefBase)
        }
      : undefined;
  }

  async session(): Promise<SessionState> {
    const view = await this.view();
    return {
      isWanted: true,
      viewId: view.id,
      title: view.title,
      announcement: this.#announcement
    };
  }

  async view(): Promise<GlicView> {
    const snapshot = this.#ports.snapshot();
    const step = stepOnScreen(snapshot);
    return buildView(snapshot, step === undefined ? undefined : await this.#ports.stepCode(step));
  }

  async picture(): Promise<Picture | undefined> {
    const step = stepOnScreen(this.#ports.snapshot());
    const code = step === undefined ? undefined : await this.#ports.stepCode(step);
    return step === undefined || code === undefined ? undefined : codePicture(code, step.lines);
  }

  async nudge(event: ClipEvent): Promise<Uint8Array | undefined> {
    const language = this.#ports.language();
    const audio = await this.#ports.speak(nudgeText(event, language), language.nudgeVoice);
    if (audio === undefined) {
      this.#ports.log("The spoken nudge for Gemini could not be made");
    }

    return audio;
  }

  report(run: RunId, report: BridgeReport): void {
    switch (report.kind) {
      case "state":
        this.#onState(run, report);
        return;
      case "caption":
        this.#onCaption(run, report);
        return;
      case "closed":
        if (
          this.#changeIfCurrent(run, status => ({
            ...status,
            state: "IDLE"
          }))
        ) {
          this.#end(this.#status);
        }

        return;
    }
  }

  detached(): void {
    this.#clearHint();
    this.#run = undefined;
    this.#set({
      ...this.#status,
      state: "IDLE",
      error: TAKEN_OVER
    });
  }

  #end(status: VoiceStatus): void {
    this.#clearHint();
    this.#run = undefined;
    this.#ports.bridge.detach(this);
    this.#set(status);
  }

  #fail(run: RunId, reason: string): void {
    if (this.#run !== run) {
      return;
    }

    this.#end({
      ...this.#status,
      state: "ERROR",
      error: reason
    });
    this.#ports.warn(`Voice session: ${reason}`);
  }

  #onState(run: RunId, report: Extract<BridgeReport, { kind: "state" }>): void {
    this.#changeIfCurrent(run, status => {
      switch (report.state) {
        case "live":
          return {
            ...status,
            state: status.state === "SPEAKING" ? "SPEAKING" : "LISTENING",
            error: null
          };
        case "failed":
          return {
            ...status,
            state: "ERROR",
            error: report.detail === "" ? LIVE_FAILED : report.detail
          };
        case "opening":
        case "briefing":
        case "paused":
        case "reconnecting":
          return {
            ...status,
            state: "CONNECTING",
            error: null
          };
      }
    });
  }

  /** Gemini's and the user's caption lines: shown in the chat, and Gemini's final lines read for cues. */
  #onCaption(run: RunId, report: CaptionReport): void {
    const isCurrent = this.#changeIfCurrent(run, status => {
      this.#lines = applyCaptionReport(this.#lines, report);
      return {
        ...status,
        state: speakingState(status.state, report),
        captions: this.#lines.map(line => line.caption)
      };
    });
    const isNewFinalLine =
      isCurrent && report.speaker === "gemini" && report.isFinal && !this.#handledLines.has(report.line);
    if (!isNewFinalLine) {
      return;
    }

    this.#handledLines.add(report.line);
    void this.#runAll(run, parseCues(report.text));
  }

  async #runAll(run: RunId, commands: readonly VoiceCommand[]): Promise<void> {
    for (const command of commands) {
      if (this.#run !== run) {
        return;
      }

      if (command.kind === "endVoiceSession") {
        this.stop();
        return;
      }

      try {
        this.#ports.log(`Gemini's cue: ${JSON.stringify(await this.#ports.runCommand(command))}`);
      } catch (error) {
        this.#ports.log(`Gemini's cue failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  /** A new agent answer becomes the next announcement while a session runs. */
  #onSnapshot(snapshot: ViewSnapshot): void {
    const before = this.#previous;
    this.#previous = snapshot;

    if (this.#run === undefined) {
      return;
    }

    const arrived = newAgentTurn(before, snapshot);
    if (arrived === undefined) {
      return;
    }

    this.#announcement = {
      id: (this.#announcement?.id ?? 0) + 1,
      event: arrived.walkthrough === undefined ? "answer" : "walkthrough"
    };
  }

  /** Changes the status when `run` is still the current one, and says whether it was. */
  #changeIfCurrent(run: RunId, change: (status: VoiceStatus) => VoiceStatus): boolean {
    if (this.#run !== run) {
      return false;
    }

    this.#set(change(this.#status));
    return true;
  }

  #set(status: VoiceStatus): void {
    const previous = this.#status;
    const isSame =
      previous.state === status.state && previous.error === status.error && previous.captions === status.captions;
    this.#status = status;

    if (isSame) {
      return;
    }

    for (const listener of this.#listeners) {
      listener(status);
    }
  }

  #clearHint(): void {
    clearTimeout(this.#hint);
    this.#hint = undefined;
  }
}
