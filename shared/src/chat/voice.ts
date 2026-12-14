import type { MessageKey } from "@/shared/src/i18n/index.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { VoiceTypingState } from "@/shared/src/protocol/index.ts";
import type { VoiceTypingView } from "@/shared/src/protocol/index.ts";

/** The microphone button's label and tooltip at rest: it starts voice typing into the chat box. */
export const DICTATION_TITLE = "chat_mic_dictate" satisfies MessageKey;

/** What the mic button says in each state, for every host that draws it. */
const VOICE_TYPING_TITLES = {
  [VoiceTypingState.IDLE]: DICTATION_TITLE,
  [VoiceTypingState.STARTING]: "voice_typing_listening",
  [VoiceTypingState.LISTENING]: "voice_typing_stop",
  [VoiceTypingState.TRANSCRIBING]: "voice_typing_transcribing"
} as const satisfies Record<VoiceTypingState, MessageKey>;

/** The voice typing view before the mic is first pressed. */
export const VOICE_TYPING_AT_REST = {
  state: VoiceTypingState.IDLE,
  level: 0,
  downloadPercent: null
} as const satisfies VoiceTypingView;

/** The mic button's label and tooltip for where voice typing is; the model's download, while it runs, says so. */
export function voiceTypingTitle(view: VoiceTypingView) {
  if (view.downloadPercent !== null) {
    return translate("voice_typing_downloading", [String(view.downloadPercent)]);
  }

  return translate(VOICE_TYPING_TITLES[view.state]);
}

const PERCENT = 100;

/**
 * What the meter beside the mic button shows, from 0 to 1: the model's download while it runs, else the microphone's
 * loudness while it listens; `null` hides the meter.
 */
export function voiceTypingMeter(view: VoiceTypingView) {
  if (view.downloadPercent !== null) {
    return view.downloadPercent / PERCENT;
  }

  return view.state === VoiceTypingState.LISTENING ? view.level : null;
}

/** Whether the mic button shows itself pressed: from the press until the text is in. */
export function isVoiceTypingActive(view: VoiceTypingView) {
  return view.state !== VoiceTypingState.IDLE;
}
