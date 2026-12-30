// The host's one line to the speech engine: started on first use, kept for the host's life, restarted after a crash.
import { errorText } from "@/shared/src/text.ts";

import { parseSpeechEvent, SpeechCommandType, SpeechErrorKind, SpeechEventType } from "./protocol.ts";
import type { SpeechCommand, SpeechEvent } from "./protocol.ts";
import { spawnSpeechProcess } from "./speech-process.ts";
import type { SpawnSpeech, SpeechProcess } from "./speech-process.ts";

export const SpeechSendKind = {
  SENT: "sent",
  UNAVAILABLE: "unavailable"
} as const;

/** Whether a command reached the engine; when it could not be started, why (for a log). */
type SpeechSendResult =
  | { readonly kind: typeof SpeechSendKind.SENT }
  | {
      readonly kind: typeof SpeechSendKind.UNAVAILABLE;
      readonly reason: string;
    };

interface SpeechClientOptions {
  /** The absolute path of the `speech-to-text` binary the host ships. */
  readonly binary: string;
  /** Where the engine keeps the model it downloads on first use: a folder of the host's own. */
  readonly modelFolder: string;
  /** Hears every event; an engine that dies reports as an `engineUnavailable` error. */
  readonly onEvent: (event: SpeechEvent) => void;
  /** The process; replaced by a fake under test. */
  readonly spawn?: SpawnSpeech;
}

/** The host's line to the speech engine: started on the first command, restarted after a crash. */
export function createSpeechClient({ binary, modelFolder, onEvent, spawn = spawnSpeechProcess }: SpeechClientOptions) {
  let running: SpeechProcess | undefined;

  function start() {
    const started = spawn({
      binary,
      modelFolder
    });
    started.onLine(line => {
      const event = parseSpeechEvent(line);
      if (event !== undefined) {
        onEvent(event);
      }
    });
    started.onExit(reason => {
      if (running !== started) {
        return;
      }

      running = undefined;
      onEvent({
        type: SpeechEventType.ERROR,
        kind: SpeechErrorKind.ENGINE_UNAVAILABLE,
        message: reason
      });
    });
    return started;
  }

  return {
    /** Sends a command, starting the engine first when it is not running. */
    send(command: SpeechCommand) {
      try {
        running ??= start();
      } catch (error) {
        return {
          kind: SpeechSendKind.UNAVAILABLE,
          reason: errorText(error)
        } satisfies SpeechSendResult;
      }

      running.writeLine(JSON.stringify(command));
      return { kind: SpeechSendKind.SENT } satisfies SpeechSendResult;
    },
    /** Cancels what runs and ends the engine; a later command starts it again. */
    dispose() {
      const ending = running;
      running = undefined;
      ending?.writeLine(JSON.stringify({ type: SpeechCommandType.CANCEL } satisfies SpeechCommand));
      ending?.close();
    }
  };
}
