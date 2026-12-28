import { decodeWav, encodeWav } from "@/shared/src/audio/index.ts";
import { MILLISECONDS_PER_SECOND, placeWords } from "@/shared/src/narration/speech/assemble.ts";
import { AudioFormat } from "@/shared/src/narration/speech/types.ts";
import type { NarrationClip, SpokenChunk } from "@/shared/src/narration/speech/types.ts";

const BYTES_PER_SAMPLE = 2;

/** Joins the chunks (each a WAV file of one sound format) into one clip; a chunk starts where the samples before it end. */
export function assembleWavClip({ text, chunks }: { text: string; chunks: readonly SpokenChunk[] }) {
  const decoded = chunks.map(spoken => decodeWav(spoken.audio));
  const [first] = decoded;
  const sampleRate = first?.sampleRate ?? 1;
  const channels = first?.channels ?? 1;
  const chunkStarts: number[] = [];
  let byteCount = 0;
  for (const { pcm } of decoded) {
    chunkStarts.push(Math.floor((byteCount / (BYTES_PER_SAMPLE * channels * sampleRate)) * MILLISECONDS_PER_SECOND));
    byteCount += pcm.byteLength;
  }
  const pcm = new Uint8Array(byteCount);
  let position = 0;
  for (const part of decoded) {
    pcm.set(part.pcm, position);
    position += part.pcm.byteLength;
  }
  return {
    mimeType: AudioFormat.WAV,
    audio:
      byteCount === 0
        ? new Uint8Array(0)
        : encodeWav({
            pcm,
            sampleRate,
            channels
          }),
    words: placeWords({
      text,
      chunks,
      chunkStarts
    })
  } satisfies NarrationClip;
}
