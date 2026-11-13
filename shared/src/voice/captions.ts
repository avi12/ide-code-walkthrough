import type { CaptionView, Speaker } from "@/shared/src/protocol/views.ts";

export const MAX_CAPTIONS = 8;

/** Ends every line, so the next fragment starts a new one (at the end of a turn). */
export function closeCaptions(captions: readonly CaptionView[]) {
  return captions.map(caption => ({
    ...caption,
    isOpen: false
  }));
}

/** Joins a transcription fragment onto the speaker's open line, or starts a new line; keeps the latest lines. */
export function appendCaption({
  captions,
  speaker,
  text
}: {
  captions: readonly CaptionView[];
  speaker: Speaker;
  text: string;
}) {
  const last = captions.at(-1);
  const isOpenForSpeaker = last !== undefined && last.isOpen && last.speaker === speaker;
  if (isOpenForSpeaker) {
    return [
      ...captions.slice(0, -1),
      {
        ...last,
        text: last.text + text
      }
    ] satisfies readonly CaptionView[];
  }

  return [
    ...closeCaptions(captions),
    {
      speaker,
      text: text.trimStart(),
      isOpen: true
    }
  ].slice(-MAX_CAPTIONS);
}
