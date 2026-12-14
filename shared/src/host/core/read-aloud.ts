import type { ClipPlayback } from "@/shared/src/host/audio/host-clip-playback.ts";
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import { AnswerNarrationKind, answerNarrationOf } from "@/shared/src/host/narration/narration-view.ts";
import type { TurnId } from "@/shared/src/index.ts";
import type { NarrationService } from "@/shared/src/node/index.ts";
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
  playback: ClipPlayback | undefined;
  chat: HostPorts["chat"];
}) {
  const answer = snapshot.turns.find(candidate => candidate.id === turn);
  if (answer === undefined) {
    return;
  }

  const outcome = await answerNarrationOf({
    turn,
    markdown: answer.text,
    narration,
    settings,
    ...(playback === undefined ? {} : { playback })
  });
  if (outcome.kind === AnswerNarrationKind.READY) {
    chat.showAnswerNarration(outcome.view);
    return;
  }

  chat.showAnswerNarrationFailed(outcome.view);
}
