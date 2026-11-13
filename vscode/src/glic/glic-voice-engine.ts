// The subscription engine as a `VoiceEngine`: the shared Gemini bridge engine, wired to this extension's walkthrough,
// narration, editor and browser. The pure parts live in `shared/src/node/glic`.
import { NORMAL_RATE } from "@ide-code-walkthrough/shared";
import type { ProjectPath, VoiceName } from "@ide-code-walkthrough/shared";
import { GlicBridge, GlicVoiceEngine } from "@ide-code-walkthrough/shared/node";
import type { GlicEnginePorts, NarrationService } from "@ide-code-walkthrough/shared/node";
import { liveLanguageById } from "@ide-code-walkthrough/shared/voice";

import type { LiveSettings } from "@/vscode/src/settings/settings-model.ts";
import type { ObservableWalkthrough } from "@/vscode/src/voice/api-key-voice-engine.ts";
import { VOICE_ROLE, VOICE_STYLE } from "@/vscode/src/voice/voice-brief.ts";
import { VoiceCommandRunner } from "@/vscode/src/voice/voice-command-runner.ts";
import type { VoiceEngine } from "@/vscode/src/voice/voice-engine.ts";

import { codeLinesOf } from "./code-lines.ts";

export interface GlicEngineParts {
  readonly walkthrough: ObservableWalkthrough;
  readonly settings: () => LiveSettings;
  /** The lines of a project file as the editor holds them (unsaved edits included); undefined when it cannot be read. */
  readonly readLines: (file: ProjectPath) => Promise<readonly string[] | undefined>;
  /** The spoken text as MP3; undefined when narration is off or failed. */
  readonly speak: (text: string, voice: VoiceName) => Promise<Uint8Array | undefined>;
  readonly openExternal: (url: string) => PromiseLike<unknown>;
  readonly onChange: () => void;
  readonly warn: (message: string) => void;
  readonly log?: (message: string) => void;
}

export class GlicSubscriptionEngine implements VoiceEngine {
  readonly #engine: GlicVoiceEngine;
  readonly #bridge: GlicBridge;
  readonly #unsubscribe: () => void;

  constructor(parts: GlicEngineParts) {
    const commands = new VoiceCommandRunner(parts.walkthrough, {
      onStepReported: () => undefined,
      onEndRequested: () => undefined
    });
    this.#bridge = new GlicBridge(error =>
      parts.log?.(`Gemini bridge: ${error instanceof Error ? error.message : String(error)}`)
    );
    const ports: GlicEnginePorts = {
      bridge: this.#bridge,
      snapshot: () => parts.walkthrough.current,
      subscribe: listener => parts.walkthrough.subscribe(listener),
      async stepCode(step) {
        const lines = await parts.readLines(step.file);
        return lines === undefined
          ? undefined
          : codeLinesOf({
              documentLines: lines,
              range: step.lines
            });
      },
      speak: parts.speak,
      language: () => liveLanguageById(parts.settings().language),
      briefBase: {
        role: VOICE_ROLE,
        style: VOICE_STYLE
      },
      runCommand: command => Promise.resolve(commands.run(command)),
      openExternal: parts.openExternal,
      warn: parts.warn,
      log: message => parts.log?.(message)
    };
    this.#engine = new GlicVoiceEngine(ports);
    this.#unsubscribe = this.#engine.onChange(parts.onChange);
  }

  get current() {
    return this.#engine.current;
  }

  start() {
    void this.#engine.start();
  }

  stop() {
    this.#engine.stop();
  }

  dispose() {
    this.#unsubscribe();
    this.#engine.dispose();
    void this.#bridge.dispose();
  }
}

/** Speaks a nudge at the normal rate, or nothing when narration is off (the extension then skips the nudge). */
export function nudgeSpeaker({ narration, isEnabled }: { narration: NarrationService; isEnabled: () => boolean }) {
  return async (text: string, voice: VoiceName) => {
    if (!isEnabled()) {
      return undefined;
    }

    const result = await narration.narrate({
      text,
      voice,
      rate: NORMAL_RATE
    });
    return result.kind === "ready" ? result.outcome.clip.audio : undefined;
  };
}
