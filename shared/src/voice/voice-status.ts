import type { CaptionView, VoiceState } from "@/shared/src/protocol/views.ts";

/** The voice conversation as the UI shows it, as one immutable value. */
export interface VoiceStatus {
  readonly state: VoiceState;
  readonly captions: readonly CaptionView[];
  readonly error: string | null;
}

export const IDLE_VOICE: VoiceStatus = {
  state: "IDLE",
  captions: [],
  error: null
};

export const isVoiceActive = (state: VoiceState): boolean =>
  state === "CONNECTING" || state === "LISTENING" || state === "SPEAKING";
