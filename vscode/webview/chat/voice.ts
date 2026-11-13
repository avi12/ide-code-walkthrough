import type { VoiceState, VoiceView } from "@ide-code-walkthrough/shared/protocol";

export interface VoiceWording {
  readonly label: string;
  readonly micTitle: string;
}

const START = "Start a voice conversation (Gemini Live)";
const STOP = "Stop the voice conversation";

export const VOICE_WORDING: Readonly<Record<VoiceState, VoiceWording>> = {
  IDLE: {
    label: "Voice session ended",
    micTitle: START
  },
  CONNECTING: {
    label: "Connecting to Gemini Live",
    micTitle: STOP
  },
  LISTENING: {
    label: "Listening",
    micTitle: STOP
  },
  SPEAKING: {
    label: "Gemini is speaking",
    micTitle: STOP
  },
  ERROR: {
    label: "Voice session stopped",
    micTitle: START
  }
};

export const DICTATION_TITLE = "Dictate with voice typing";

export function isVoiceRunning(state: VoiceState) {
  return state !== "IDLE" && state !== "ERROR";
}

export function micTitle(voice: VoiceView) {
  return voice.isLive ? VOICE_WORDING[voice.state].micTitle : DICTATION_TITLE;
}
