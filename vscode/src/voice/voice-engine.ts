import type { VoiceStatus } from "@ide-code-walkthrough/shared/voice";

/** What carries the voice conversation; picked in the settings. */
export interface VoiceEngine {
  readonly current: VoiceStatus;
  /** Does nothing while a conversation is already active. */
  start(): void;
  stop(): void;
  dispose(): void;
}

export type DeviceOpening =
  | { readonly kind: "opened" }
  | {
      readonly kind: "unavailable";
      readonly reason: string;
    };

export interface AudioHandlers {
  /** Base64 of 16-bit little-endian PCM at 16 kHz. */
  readonly onMicrophone: (pcm: string) => void;
  readonly onSpeaking: (isSpeaking: boolean) => void;
}

/** The microphone and the speakers, wherever they live (the chat page): the engine only sees this. */
export interface VoiceAudio {
  open(handlers: AudioHandlers): Promise<DeviceOpening>;
  /** Base64 of 16-bit little-endian PCM at 24 kHz. */
  play(pcm: string): void;
  flush(): void;
  close(): void;
}
