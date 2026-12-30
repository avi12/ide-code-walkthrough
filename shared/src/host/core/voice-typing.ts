// Voice typing, the whole flow, once for every IDE: the mic press, the speech engine's events, the mic button's
// state, the first download of the model, the errors in words, and the transcript put in the prompt. A host only
// draws the button (`showVoiceTyping`) and puts text where its cursor is (`insertPrompt`).
import path from "node:path";

import { VOICE_TYPING_AT_REST } from "@/shared/src/chat/voice.ts";
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import type { ChatSurface } from "@/shared/src/host/webview/surfaces.ts";
import type { MessageKey } from "@/shared/src/i18n/index.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import {
  createSpeechClient,
  SpeechCommandType,
  SpeechErrorKind,
  SpeechEventType,
  speechFileName,
  SpeechSendKind
} from "@/shared/src/node/speech/index.ts";
import type { SpawnSpeech, SpeechEvent } from "@/shared/src/node/speech/index.ts";
import { VoiceTypingState } from "@/shared/src/protocol/index.ts";
import type { VoiceTypingView } from "@/shared/src/protocol/index.ts";

const PERCENT = 100;

/** What each failure tells the user; `true` where the engine's own reason is added. */
const ERROR_MESSAGES = {
  [SpeechErrorKind.NO_MICROPHONE]: ["voice_typing_error_no_microphone", false],
  [SpeechErrorKind.MICROPHONE_BLOCKED]: ["voice_typing_error_microphone_blocked", false],
  [SpeechErrorKind.MICROPHONE_FAILED]: ["voice_typing_error_microphone_failed", true],
  [SpeechErrorKind.DOWNLOAD_FAILED]: ["voice_typing_error_download_failed", false],
  [SpeechErrorKind.MODEL_CORRUPT]: ["voice_typing_error_model_corrupt", false],
  [SpeechErrorKind.MODEL_FAILED]: ["voice_typing_error_model_failed", true],
  [SpeechErrorKind.BAD_COMMAND]: ["voice_typing_error_unavailable", true],
  [SpeechErrorKind.ENGINE_UNAVAILABLE]: ["voice_typing_error_unavailable", true]
} as const satisfies Record<SpeechErrorKind, readonly [MessageKey, boolean]>;

/** The user's words for a failure of the engine. */
function voiceTypingError({ kind, message }: { kind: SpeechErrorKind; message: string }) {
  const [key, hasReason] = ERROR_MESSAGES[kind];
  return hasReason ? translate(key, message) : translate(key);
}

/** Where the engine runs from and keeps its model; absent in a host that ships no engine. */
export interface SpeechSetup {
  /** The folder of the shipped native binaries. */
  readonly nativeFolder: string;
  /** A folder of the host's own that outlasts an update, for the model. */
  readonly modelFolder: string;
  /** The process; replaced by a fake under test. */
  readonly spawn?: SpawnSpeech;
}

export interface VoiceTypingPorts {
  readonly chat: Pick<ChatSurface, "showVoiceTyping" | "insertPrompt">;
  readonly notifier: Pick<HostPorts["notifier"], "info" | "warn">;
}

/** Voice typing over the speech engine: the mic button's state, the engine's events and the transcript. */
export function createVoiceTyping({ ports, setup }: { ports: VoiceTypingPorts; setup: SpeechSetup }) {
  let view: VoiceTypingView = VOICE_TYPING_AT_REST;

  function show(change: Partial<VoiceTypingView>) {
    view = {
      ...view,
      ...change
    };
    ports.chat.showVoiceTyping(view);
  }

  function rest() {
    show({
      state: VoiceTypingState.IDLE,
      level: 0,
      downloadPercent: null
    });
  }

  function fail(failure: { kind: SpeechErrorKind; message: string }) {
    rest();
    ports.notifier.warn(voiceTypingError(failure));
  }

  function hear(event: SpeechEvent) {
    switch (event.type) {
      case SpeechEventType.MODEL_PROGRESS: {
        const isDone = event.totalBytes === 0 || event.receivedBytes >= event.totalBytes;
        show({
          downloadPercent: isDone ? null : Math.floor((event.receivedBytes * PERCENT) / event.totalBytes)
        });
        return;
      }
      case SpeechEventType.LISTENING:
        show({
          state: VoiceTypingState.LISTENING,
          level: 0
        });
        return;
      case SpeechEventType.LEVEL:
        if (view.state === VoiceTypingState.LISTENING) {
          show({ level: event.value });
        }

        return;
      case SpeechEventType.TRANSCRIBING:
        show({
          state: VoiceTypingState.TRANSCRIBING,
          level: 0
        });
        return;
      case SpeechEventType.TRANSCRIPT:
        rest();

        if (event.text === "") {
          ports.notifier.info(translate("voice_typing_nothing_heard"));
          return;
        }

        ports.chat.insertPrompt({ text: event.text });
        return;
      case SpeechEventType.ERROR:
        fail(event);
        return;
    }
  }

  const client = createSpeechClient({
    binary: path.join(setup.nativeFolder, speechFileName(process.platform)),
    modelFolder: setup.modelFolder,
    onEvent: hear,
    ...(setup.spawn === undefined ? {} : { spawn: setup.spawn })
  });

  /** Sends `type`; an engine that cannot be reached is a failure the user is told about. */
  function send(type: (typeof SpeechCommandType)[keyof typeof SpeechCommandType]) {
    const sent = client.send({ type });
    if (sent.kind === SpeechSendKind.UNAVAILABLE) {
      fail({
        kind: SpeechErrorKind.ENGINE_UNAVAILABLE,
        message: sent.reason
      });
    }

    return sent.kind !== SpeechSendKind.UNAVAILABLE;
  }

  return {
    view: () => view,
    /** The mic button: starts listening, or stops and transcribes; a press while transcribing waits for the text. */
    press() {
      switch (view.state) {
        case VoiceTypingState.IDLE:
          if (send(SpeechCommandType.START)) {
            show({ state: VoiceTypingState.STARTING });
          }

          return;
        case VoiceTypingState.STARTING:
        case VoiceTypingState.LISTENING:
          send(SpeechCommandType.STOP);
          return;
        case VoiceTypingState.TRANSCRIBING:
          return;
      }
    },
    /** Drops the recording or the transcription under way, without typing anything. */
    cancel() {
      if (view.state === VoiceTypingState.IDLE) {
        return;
      }

      send(SpeechCommandType.CANCEL);
      rest();
    },
    /** Ends the engine; a host being swapped or closed calls it. */
    dispose() {
      client.dispose();
    }
  };
}

/** Voice typing for one host: what `createVoiceTyping` returns. */
export type VoiceTyping = ReturnType<typeof createVoiceTyping>;
