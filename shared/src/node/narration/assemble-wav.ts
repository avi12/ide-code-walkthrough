import { decodeWav, encodeWav, frameBytes } from "@/shared/src/audio/index.ts";
import { assembleClip, BITS_PER_BYTE } from "@/shared/src/narration/speech/assemble.ts";
import { AudioFormat } from "@/shared/src/narration/speech/types.ts";
import type { NarrationClip, SpokenChunk } from "@/shared/src/narration/speech/types.ts";

/** Joins the chunks (each a WAV file of one sound format) into one clip, by their samples. */
export function assembleWavClip({ text, chunks }: { text: string; chunks: readonly SpokenChunk[] }) {
  const decoded = chunks.map(spoken => decodeWav(spoken.audio));
  const { sampleRate, channels } = decoded[0] ?? {
    sampleRate: 1,
    channels: 1
  };
  const { audio, words } = assembleClip({
    text,
    chunks: chunks.map((spoken, i) => ({
      ...spoken,
      audio: decoded[i]?.pcm ?? new Uint8Array()
    })),
    bitsPerSecond: frameBytes({ channels }) * BITS_PER_BYTE * sampleRate
  });
  return {
    mimeType: AudioFormat.WAV,
    audio:
      audio.byteLength === 0
        ? audio
        : encodeWav({
            pcm: audio,
            sampleRate,
            channels
          }),
    words
  } satisfies NarrationClip;
}
