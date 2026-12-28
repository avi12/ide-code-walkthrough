import { createWordLocator } from "@/shared/src/narration/text/chunks.ts";
import { sanitizeText } from "@/shared/src/narration/text/ssml.ts";

import { AudioFormat } from "./types.ts";
import type { NarrationClip, SpokenChunk, WordBoundary } from "./types.ts";

const BITS_PER_BYTE = 8;
export const MILLISECONDS_PER_SECOND = 1000;
const TICKS_PER_MILLISECOND = 10_000;

/** Each service's mp3 has a constant bit rate, so a byte count is a duration. */
export function mp3Milliseconds({ byteCount, bitsPerSecond }: { byteCount: number; bitsPerSecond: number }) {
  return Math.floor((byteCount * BITS_PER_BYTE * MILLISECONDS_PER_SECOND) / bitsPerSecond);
}

/** Puts every word of the chunks on the joined timeline and in the original text; `chunkStarts` says when each chunk begins. */
export function placeWords({
  text,
  chunks,
  chunkStarts
}: {
  text: string;
  chunks: readonly SpokenChunk[];
  chunkStarts: readonly number[];
}) {
  // Boundaries spell words as they were sent, with straightened quotes: same length, so indexes carry over
  const spokenText = sanitizeText(text);
  const words: WordBoundary[] = [];
  for (const [index, spoken] of chunks.entries()) {
    const chunkStart = chunkStarts[index] ?? 0;
    const locate = createWordLocator({
      text: spokenText,
      start: spoken.chunk.start
    });
    for (const word of spoken.words) {
      const textOffset = word.chunkOffset === undefined ? locate(word.text) : spoken.chunk.start + word.chunkOffset;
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
  }
  return words;
}

/** Joins the chunks' audio into one clip and puts every word on the joined timeline and in the original text. */
export function assembleClip({
  text,
  chunks,
  bitsPerSecond
}: {
  text: string;
  chunks: readonly SpokenChunk[];
  /** The bit rate of the service's mp3. */
  bitsPerSecond: number;
}) {
  const chunkStarts: number[] = [];
  let audioLength = 0;
  for (const spoken of chunks) {
    chunkStarts.push(
      mp3Milliseconds({
        byteCount: audioLength,
        bitsPerSecond
      })
    );
    audioLength += spoken.audio.byteLength;
  }
  const audio = new Uint8Array(audioLength);
  let position = 0;
  for (const spoken of chunks) {
    audio.set(spoken.audio, position);
    position += spoken.audio.byteLength;
  }
  return {
    mimeType: AudioFormat.MP3,
    audio,
    words: placeWords({
      text,
      chunks,
      chunkStarts
    })
  } satisfies NarrationClip;
}
