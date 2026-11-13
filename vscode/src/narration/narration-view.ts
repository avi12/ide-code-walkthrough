import type { NarrationClip } from "@ide-code-walkthrough/shared";
import { buildSubtitleSpans } from "@ide-code-walkthrough/shared";
import type { NarrationView } from "@ide-code-walkthrough/shared/protocol";
import { milliseconds } from "@ide-code-walkthrough/shared/protocol";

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
