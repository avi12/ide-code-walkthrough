// A decoded clip: 16-bit little-endian PCM, interleaved by channel. Every host plays this one shape.
import { MILLISECONDS_PER_SECOND } from "@/shared/src/narration/speech/assemble.ts";

const BYTES_PER_SAMPLE = 2;

export interface PcmClip {
  readonly pcm: Uint8Array;
  readonly sampleRate: number;
  readonly channels: number;
}

/** The size in bytes of one frame (one sample of every channel). */
export function frameBytes({ channels }: Pick<PcmClip, "channels">) {
  return channels * BYTES_PER_SAMPLE;
}

/** The number of whole frames the clip holds. */
export function frameCount(clip: PcmClip) {
  return Math.floor(clip.pcm.length / frameBytes(clip));
}

/** How long the clip plays, in milliseconds. */
export function durationMs(clip: PcmClip) {
  return (frameCount(clip) / clip.sampleRate) * MILLISECONDS_PER_SECOND;
}

/** The frame a moment falls on, clamped to the clip. */
export function frameAt({ clip, milliseconds }: { clip: PcmClip; milliseconds: number }) {
  const frame = Math.round((milliseconds / MILLISECONDS_PER_SECOND) * clip.sampleRate);
  return Math.min(frameCount(clip), Math.max(0, frame));
}

/** The moment a frame starts at, in milliseconds. */
export function millisecondsAt({ clip, frame }: { clip: PcmClip; frame: number }) {
  return (frame / clip.sampleRate) * MILLISECONDS_PER_SECOND;
}

/** The rest of the clip from a moment on, sharing its bytes. */
export function sliceFrom({ clip, milliseconds }: { clip: PcmClip; milliseconds: number }) {
  const start =
    frameAt({
      clip,
      milliseconds
    }) * frameBytes(clip);
  return {
    ...clip,
    pcm: clip.pcm.subarray(start)
  };
}
