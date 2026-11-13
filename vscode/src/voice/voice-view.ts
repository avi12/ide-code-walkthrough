import type { VoiceView } from "@ide-code-walkthrough/shared/protocol";
import type { VoiceStatus } from "@ide-code-walkthrough/shared/voice";

/** What the chat page shows of the voice conversation; the mic button turns into a voice control only when live. */
export function voiceViewOf({ status, isLive }: { status: VoiceStatus; isLive: boolean }) {
  return {
    isLive,
    state: status.state,
    captions: status.captions,
    error: status.error
  } satisfies VoiceView;
}
