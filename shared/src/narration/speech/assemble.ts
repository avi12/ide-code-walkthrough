import { createWordLocator } from "@/shared/src/narration/text/chunks.ts";
import { sanitizeText } from "@/shared/src/narration/text/ssml.ts";

import type { NarrationClip, SpokenChunk, WordBoundary } from "./types.ts";

const MP3_BITS_PER_SECOND = 48_000;
const BITS_PER_BYTE = 8;
export const MILLISECONDS_PER_SECOND = 1000;
const TICKS_PER_MILLISECOND = 10_000;

/** The mp3 format is constant bit rate (its name states the rate), so a byte count is a duration. */
export function mp3Milliseconds(byteCount: number) {
  return Math.floor((byteCount * BITS_PER_BYTE * MILLISECONDS_PER_SECOND) / MP3_BITS_PER_SECOND);
}

/** Joins the chunks' audio into one clip and puts every word on the joined timeline and in the original text. */
export function assembleClip({ text, chunks }: { text: string; chunks: readonly SpokenChunk[] }) {
  // Boundaries spell words as they were sent, with straightened quotes: same length, so indexes carry over
  const spokenText = sanitizeText(text);
  const words: WordBoundary[] = [];
  let audioLength = 0;
  for (const spoken of chunks) {
    const chunkStart = mp3Milliseconds(audioLength);
    const locate = createWordLocator({
      text: spokenText,
      start: spoken.chunk.start
    });
    for (const word of spoken.words) {
      const textOffset = locate(word.text);
      if (textOffset === undefined) {
        continue;
      }

      words.push({
        offsetMilliseconds: chunkStart + Math.floor(word.offsetTicks / TICKS_PER_MILLISECOND),
        durationMilliseconds: Math.floor(word.durationTicks / TICKS_PER_MILLISECOND),
        text: text.slice(textOffset, textOffset + word.text.length),
        textOffset
      });
    }
    audioLength += spoken.audio.byteLength;
  }
  const audio = new Uint8Array(audioLength);
  let position = 0;
  for (const spoken of chunks) {
    audio.set(spoken.audio, position);
    position += spoken.audio.byteLength;
  }
  return {
    mimeType: "audio/mpeg",
    audio,
    words
  } satisfies NarrationClip;
}
