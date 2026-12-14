import type { ClipPlayback } from "@/shared/src/host/audio/host-clip-playback.ts";
import { LoadOutcomeKind } from "@/shared/src/host/audio/host-clip-playback.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import type { NarrationClip, RatePercent, TurnId, VoiceName } from "@/shared/src/index.ts";
import { buildSubtitleSpans, spokenText } from "@/shared/src/index.ts";
import type { NarrationService } from "@/shared/src/node/index.ts";
import { NarrationOutcomeKind } from "@/shared/src/node/narration/service.ts";
import type { AnswerNarrationFailedView, AnswerNarrationView, NarrationView } from "@/shared/src/protocol/index.ts";
import { answerClip, milliseconds } from "@/shared/src/protocol/index.ts";

/** What the step page plays and shows: the audio, the text cut into words, and when each word starts. */
export function narrationViewOf({ key, text, clip }: { key: NarrationView["key"]; text: string; clip: NarrationClip }) {
  return {
    key,
    mimeType: clip.mimeType,
    audio: Buffer.from(clip.audio).toString("base64"),
    spans: buildSubtitleSpans({
      text,
      words: clip.words
    }),
    starts: clip.words.map(word => milliseconds(word.offsetMilliseconds))
  } satisfies NarrationView;
}

export const AnswerNarrationKind = {
  READY: "ready",
  FAILED: "failed"
} as const;

/** What becomes of the narration of an answer: its audio ready (held by the host or carried), or why there is none. */
export type AnswerNarrationOutcome =
  | {
      readonly kind: typeof AnswerNarrationKind.READY;
      readonly view: AnswerNarrationView;
    }
  | {
      readonly kind: typeof AnswerNarrationKind.FAILED;
      readonly view: AnswerNarrationFailedView;
    };

/** The narration of the answer in `turn` for the chat, or why there is none. */
export async function answerNarrationOf({
  turn,
  markdown,
  narration,
  settings,
  playback
}: {
  turn: TurnId;
  markdown: string;
  narration: NarrationService;
  settings: {
    isEnabled: boolean;
    voice: VoiceName;
    rate: RatePercent;
  };
  /** Where the audio plays when the host plays it; without it the view carries the audio for the page. */
  playback?: ClipPlayback;
}) {
  function failed(message: string) {
    return {
      kind: AnswerNarrationKind.FAILED,
      view: {
        turn,
        message
      }
    } satisfies AnswerNarrationOutcome;
  }

  if (!settings.isEnabled) {
    return failed(translate("narration_off"));
  }

  const result = await narration.narrate({
    text: spokenText(markdown),
    voice: settings.voice,
    rate: settings.rate
  });
  if (result.kind !== NarrationOutcomeKind.READY) {
    return failed(translate("narration_failed", result.message));
  }

  const { clip } = result.outcome;
  if (playback !== undefined) {
    const loaded = await playback.load({
      clip: answerClip(turn),
      audio: clip.audio
    });
    if (loaded.kind === LoadOutcomeKind.FAILED) {
      return failed(loaded.message);
    }

    return {
      kind: AnswerNarrationKind.READY,
      view: {
        turn,
        mimeType: clip.mimeType,
        // The host plays it; the view says it is ready
        audio: ""
      }
    } satisfies AnswerNarrationOutcome;
  }

  return {
    kind: AnswerNarrationKind.READY,
    view: {
      turn,
      mimeType: clip.mimeType,
      audio: Buffer.from(clip.audio).toString("base64")
    }
  } satisfies AnswerNarrationOutcome;
}
