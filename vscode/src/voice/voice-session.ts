import { IDLE_VOICE, isVoiceActive } from "@ide-code-walkthrough/shared/voice";
import type { VoiceStatus } from "@ide-code-walkthrough/shared/voice";

import type { VoiceEngineKind } from "@/vscode/src/settings/settings-model.ts";

import type { VoiceEngine } from "./voice-engine.ts";

export type VoiceEngines = Readonly<Partial<Record<VoiceEngineKind, VoiceEngine>>>;

function unavailable(kind: VoiceEngineKind) {
  return {
    state: "ERROR",
    captions: [],
    error: `The "${kind}" voice engine is not available in the VS Code extension yet. Set codeWalkthrough.voice.engine to apiKey.`
  } satisfies VoiceStatus;
}

/** The workspace's hands-free voice conversation, on whichever engine the settings pick when it starts. */
export class VoiceSession {
  readonly #engines: VoiceEngines;
  readonly #chosenKind: () => VoiceEngineKind;
  readonly #onChange: () => void;
  #lastKind: VoiceEngineKind | undefined;
  #notice: VoiceStatus | undefined;

  constructor(engines: VoiceEngines, chosenKind: () => VoiceEngineKind, onChange: () => void) {
    this.#engines = engines;
    this.#chosenKind = chosenKind;
    this.#onChange = onChange;
  }

  /** The engine that ran last, so its status (or its last error) stays on screen after it stops. */
  get current() {
    if (this.#notice !== undefined) {
      return this.#notice;
    }

    const kind = this.#lastKind;
    return ((kind === undefined ? undefined : this.#engines[kind]?.current) ?? IDLE_VOICE) satisfies VoiceStatus;
  }

  toggle() {
    if (isVoiceActive(this.current.state)) {
      this.stop();
    } else {
      this.start();
    }
  }

  start() {
    const kind = this.#chosenKind();
    const lastKind = this.#lastKind;
    const isKindChange = lastKind !== undefined && lastKind !== kind;
    if (isKindChange) {
      this.#engines[lastKind]?.stop();
    }

    this.#lastKind = kind;
    const engine = this.#engines[kind];
    if (engine === undefined) {
      this.#notice = unavailable(kind);
      this.#onChange();
      return;
    }

    this.#notice = undefined;
    engine.start();
  }

  stop() {
    this.#notice = undefined;

    if (this.#lastKind !== undefined) {
      this.#engines[this.#lastKind]?.stop();
    }

    this.#onChange();
  }

  dispose() {
    for (const engine of Object.values(this.#engines)) {
      engine?.dispose();
    }
  }
}
