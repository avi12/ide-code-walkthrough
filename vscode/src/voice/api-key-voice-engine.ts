// The API-key engine: mic in, the official Gemini Live API in the middle, speakers out. Gemini's function calls drive
// the walkthrough (see VoiceCommandRunner); the walkthrough's changes are briefed back to Gemini (BriefingTracker).
import {
  appendCaption,
  audioMessage,
  closeCaptions,
  IDLE_VOICE,
  isVoiceActive,
  LiveClient,
  setupMessage,
  textMessage,
  VOICE_TOOLS
} from "@ide-code-walkthrough/shared/voice";
import type {
  LiveClosure,
  LiveConnection,
  LiveEvents,
  ResumeHandle,
  ServerEvent,
  SocketOpener,
  VoiceStatus
} from "@ide-code-walkthrough/shared/voice";

import type { SessionSnapshot } from "@/vscode/src/session/snapshot.ts";
import type { LiveSettings } from "@/vscode/src/settings/settings-model.ts";

import type { KeyLookup } from "./gemini-keys.ts";
import { BriefingTracker, instructions, stepShown } from "./voice-brief.ts";
import { VoiceCommandRunner } from "./voice-command-runner.ts";
import type { WalkthroughPort } from "./voice-command-runner.ts";
import type { VoiceAudio, VoiceEngine } from "./voice-engine.ts";

export const MISSING_KEY = 'No Gemini API key. Run "Code Walkthrough: Set the Gemini API Key", or set GEMINI_API_KEY';
const SETUP_REJECTED_HINT = " (check the API key, and the model name in the Code Walkthrough settings)";
const CONNECT_TIMEOUT_MS = 15_000;

export interface ObservableWalkthrough extends WalkthroughPort {
  subscribe(listener: (snapshot: SessionSnapshot) => void): () => void;
}

export interface ApiKeyEngineParts {
  readonly keys: { lookup(): Promise<KeyLookup> };
  readonly settings: () => LiveSettings;
  readonly walkthrough: ObservableWalkthrough;
  readonly audio: VoiceAudio;
  readonly openSocket: SocketOpener;
  readonly onChange: () => void;
  readonly warn: (message: string) => void;
}

interface Running {
  readonly client: LiveClient;
  readonly tracker: BriefingTracker;
  readonly commands: VoiceCommandRunner;
  isBriefed: boolean;
  isEnding: boolean;
  isSpeaking: boolean;
  /** While a tool call runs, the session changes it causes are already described by its answer. */
  isRunningTool: boolean;
}

export class ApiKeyVoiceEngine implements VoiceEngine {
  readonly #parts: ApiKeyEngineParts;
  readonly #unsubscribe: () => void;
  #status: VoiceStatus = IDLE_VOICE;
  #running: Running | undefined;
  /** Bumped by every start and stop, so a start that finishes opening after a stop closes what it opened. */
  #generation = 0;

  constructor(parts: ApiKeyEngineParts) {
    this.#parts = parts;
    this.#unsubscribe = parts.walkthrough.subscribe(snapshot => this.#observe(snapshot));
  }

  get current() {
    return this.#status;
  }

  start() {
    if (isVoiceActive(this.#status.state)) {
      return;
    }

    this.#status = {
      state: "CONNECTING",
      captions: [],
      error: null
    };
    this.#generation += 1;
    this.#publish();
    void this.#open(this.#generation);
  }

  stop() {
    this.#generation += 1;
    this.#status = {
      ...this.#status,
      state: "IDLE",
      error: null
    };
    this.#closeRunning();
    this.#publish();
  }

  dispose() {
    this.#unsubscribe();
    this.#generation += 1;
    this.#closeRunning();
  }

  #observe(snapshot: SessionSnapshot) {
    const running = this.#running;
    const briefing = running?.tracker.observe(snapshot);
    if (running !== undefined && briefing !== undefined && !running.isRunningTool) {
      running.client.send(
        textMessage({
          text: briefing.text,
          isTurnComplete: briefing.kind === "spoken"
        })
      );
    }
  }

  #closeRunning() {
    const running = this.#running;
    this.#running = undefined;

    if (running !== undefined) {
      this.#parts.audio.close();
      running.client.close();
    }
  }

  #publish() {
    this.#parts.onChange();
  }

  #change({ startGeneration, change }: { startGeneration: number; change: (status: VoiceStatus) => VoiceStatus }) {
    if (this.#generation !== startGeneration) {
      return;
    }

    this.#status = change(this.#status);
    this.#publish();
  }

  async #open(startGeneration: number) {
    const lookup = await this.#parts.keys.lookup();
    if (this.#generation !== startGeneration) {
      return;
    }

    if (lookup.kind === "missing") {
      this.#fail({
        startGeneration,
        reason: MISSING_KEY
      });
      return;
    }

    const events = this.#eventsFor(startGeneration);
    const opening = await this.#parts.audio.open({
      onMicrophone: pcm => {
        if (this.#generation === startGeneration) {
          this.#running?.client.send(audioMessage(pcm));
        }
      },
      onSpeaking: isSpeaking => events.onSpeaking(isSpeaking)
    });
    if (this.#generation !== startGeneration) {
      this.#parts.audio.close();
      return;
    }

    if (opening.kind === "unavailable") {
      this.#fail({
        startGeneration,
        reason: opening.reason
      });
      return;
    }

    const settings = this.#parts.settings();
    const system = instructions(settings.language);
    function setup(handle: ResumeHandle | undefined) {
      return setupMessage({
        model: settings.model,
        voice: settings.voice,
        systemInstruction: system,
        tools: VOICE_TOOLS,
        resumeHandle: handle
      });
    }
    const client = new LiveClient({
      apiKey: lookup.key,
      setup,
      events,
      open: this.#parts.openSocket,
      connectTimeoutMs: CONNECT_TIMEOUT_MS
    });
    const tracker = new BriefingTracker(this.#parts.walkthrough.current);
    const running: Running = {
      client,
      tracker,
      commands: new VoiceCommandRunner(this.#parts.walkthrough, {
        onStepReported: cursor => tracker.markBriefed(cursor),
        onEndRequested() {
          running.isEnding = true;
        }
      }),
      isBriefed: false,
      isEnding: false,
      isSpeaking: false,
      isRunningTool: false
    };
    this.#running = running;
    client.start();
  }

  #fail({ startGeneration, reason }: { startGeneration: number; reason: string }) {
    if (this.#generation !== startGeneration) {
      return;
    }

    this.#generation += 1;
    this.#status = {
      ...this.#status,
      state: "ERROR",
      error: reason
    };
    this.#closeRunning();
    this.#publish();
    this.#parts.warn(`Voice session: ${reason}`);
  }

  /** One session's events, ignored once that session was stopped. */
  #eventsFor(startGeneration: number) {
    const active = () =>
      (this.#generation === startGeneration ? this.#running : undefined) satisfies Running | undefined;
    const change = (update: (status: VoiceStatus) => VoiceStatus) =>
      this.#change({
        startGeneration,
        change: update
      });
    const endIfGoodbyeDone = (running: Running) => {
      if (running.isEnding && !running.isSpeaking) {
        this.stop();
      }
    };
    return {
      onConnection: (connection: LiveConnection) => {
        const running = active();
        if (connection !== "ready" || running === undefined) {
          return;
        }

        change(status => ({
          ...status,
          state: "LISTENING"
        }));
        this.#briefOnce(running);
      },
      onEvent: (event: ServerEvent) => {
        const running = active();
        if (running === undefined) {
          return;
        }

        switch (event.kind) {
          case "audio":
            this.#parts.audio.play(event.pcmBase64);
            return;
          case "interrupted":
            this.#parts.audio.flush();
            return;
          case "userText":
            change(status => ({
              ...status,
              captions: appendCaption({
                captions: status.captions,
                speaker: "USER",
                text: event.text
              })
            }));
            return;
          case "modelText":
            change(status => ({
              ...status,
              captions: appendCaption({
                captions: status.captions,
                speaker: "GEMINI",
                text: event.text
              })
            }));
            return;
          case "turnComplete":
            change(status => ({
              ...status,
              captions: closeCaptions(status.captions)
            }));
            endIfGoodbyeDone(running);
            return;
          case "toolCall":
            running.isRunningTool = true;
            try {
              running.client.send(running.commands.respond(event.calls));
            } finally {
              running.isRunningTool = false;
            }
            return;
          default:
            return;
        }
      },
      onClosed: (closure: LiveClosure) => {
        const hint = closure.isSetupRejected ? SETUP_REJECTED_HINT : "";
        this.#fail({
          startGeneration,
          reason: `${closure.reason}${hint}`
        });
      },
      onSpeaking(isSpeaking: boolean) {
        const running = active();
        if (running === undefined) {
          return;
        }

        running.isSpeaking = isSpeaking;
        change(status => ({
          ...status,
          state: isSpeaking ? "SPEAKING" : "LISTENING"
        }));
        endIfGoodbyeDone(running);
      }
    } satisfies LiveEvents & { onSpeaking(isSpeaking: boolean): void };
  }

  /** Tells Gemini, quietly, which step is on screen when it first connects (a resumed one already knows). */
  #briefOnce(running: Running) {
    if (running.isBriefed) {
      return;
    }

    running.isBriefed = true;
    const brief = stepShown(this.#parts.walkthrough.current);
    if (brief !== undefined) {
      running.client.send(
        textMessage({
          text: brief,
          isTurnComplete: false
        })
      );
    }
  }
}
