import type { ClipPlayback } from "@/shared/src/host/audio/host-clip-playback.ts";
import { LoadOutcomeKind } from "@/shared/src/host/audio/host-clip-playback.ts";
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { spokenText } from "@/shared/src/index.ts";
import type { TurnId } from "@/shared/src/index.ts";
import { SynthesisKind } from "@/shared/src/narration/speech/types.ts";
import type { NarrationService } from "@/shared/src/node/index.ts";
import { answerClip } from "@/shared/src/protocol/index.ts";
import type { SessionSnapshot } from "@/shared/src/session/index.ts";
import type { WalkthroughSettings } from "@/shared/src/settings/index.ts";

/** Reads one answer of the chat aloud, or tells the chat page why it cannot. */
export async function readAnswerAloud({
  turn,
  snapshot,
  narration,
  settings,
  playback,
  chat
}: {
  turn: TurnId;
  snapshot: SessionSnapshot;
  narration: NarrationService;
  settings: WalkthroughSettings["narration"];
  /** Where the audio plays when the host plays it; without it the chat is given the audio to play itself. */
  playback: ClipPlayback | undefined;
  chat: HostPorts["chat"];
}) {
  const answer = snapshot.turns.find(candidate => candidate.id === turn);
  if (answer === undefined) {
    return;
  }

  function fail(message: string) {
    chat.showAnswerNarrationFailed({
      turn,
      message
    });
  }

  if (!settings.isEnabled) {
    fail(translate("narration_off"));
    return;
  }

  const result = await narration.narrate({
    text: spokenText(answer.text),
    voice: settings.voice,
    rate: settings.rate
  });
  if (result.kind !== SynthesisKind.SPOKEN) {
    fail(translate("narration_failed", result.reason));
    return;
  }

  const { clip } = result;
  const loaded = await playback?.load({
    clip: answerClip(turn),
    audio: clip.audio
  });
  if (loaded?.kind === LoadOutcomeKind.FAILED) {
    fail(loaded.message);
    return;
  }

  chat.showAnswerNarration({
    turn,
    mimeType: clip.mimeType,
    // Empty where the host plays it: the view then only says it is ready
    audio: playback === undefined ? Buffer.from(clip.audio).toString("base64") : ""
  });
}
