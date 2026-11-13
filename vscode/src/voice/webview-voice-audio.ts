import type { ChatHostMessage, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";

import type { AudioHandlers, DeviceOpening, VoiceAudio } from "./voice-engine.ts";

const OPEN_TIMEOUT_MS = 10_000;

interface Opening {
  readonly resolve: (opening: DeviceOpening) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

/** The microphone and speakers in the chat page: the host asks with messages, the page answers with messages. */
export class WebviewVoiceAudio implements VoiceAudio {
  readonly #post: (message: ChatHostMessage) => void;
  readonly #workletUri: () => string | undefined;
  #handlers: AudioHandlers | undefined;
  #opening: Opening | undefined;

  constructor(post: (message: ChatHostMessage) => void, workletUri: () => string | undefined) {
    this.#post = post;
    this.#workletUri = workletUri;
  }

  open(handlers: AudioHandlers): Promise<DeviceOpening> {
    const workletUri = this.#workletUri();
    if (workletUri === undefined) {
      return Promise.resolve({
        kind: "unavailable",
        reason: "Open the Code Walkthrough chat to start a voice conversation."
      });
    }

    this.#settle({
      kind: "unavailable",
      reason: "The voice session was restarted."
    });
    this.#handlers = handlers;
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        this.#settle({
          kind: "unavailable",
          reason: "The chat page did not open the microphone in time."
        });
      }, OPEN_TIMEOUT_MS);
      this.#opening = {
        resolve,
        timer
      };
      this.#post({
        type: "voiceOpen",
        workletUri
      });
    });
  }

  play(pcm: string): void {
    this.#post({
      type: "voiceAudio",
      pcm
    });
  }

  flush(): void {
    this.#post({ type: "voiceFlush" });
  }

  close(): void {
    this.#handlers = undefined;
    this.#settle({
      kind: "unavailable",
      reason: "The voice session was stopped."
    });
    this.#post({ type: "voiceClose" });
  }

  /** The page's report; false for a message that is not about the voice devices. */
  handle(message: WebviewMessage): boolean {
    switch (message.type) {
      case "voiceDevicesReady":
        this.#settle({ kind: "opened" });
        return true;
      case "voiceDevicesFailed":
        this.#settle({
          kind: "unavailable",
          reason: message.reason
        });
        return true;
      case "voiceMic":
        this.#handlers?.onMicrophone(message.pcm);
        return true;
      case "voiceSpeaking":
        this.#handlers?.onSpeaking(message.isSpeaking);
        return true;
      default:
        return false;
    }
  }

  #settle(opening: DeviceOpening): void {
    const pending = this.#opening;
    this.#opening = undefined;

    if (pending !== undefined) {
      clearTimeout(pending.timer);
      pending.resolve(opening);
    }
  }
}
