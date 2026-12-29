// A decoded clip: 16-bit little-endian PCM, interleaved by channel. Every host plays this one shape.
import { MILLISECONDS_PER_SECOND } from "@/shared/src/narration/speech/assemble.ts";

const PCM16_MAX = 0x7fff;
const PCM16_MIN = -0x8000;
const BYTES_PER_SAMPLE = 2;

export interface PcmClip {
  readonly pcm: Uint8Array;
  readonly sampleRate: number;
  readonly channels: number;
}

/** A float sample in -1..1 as a 16-bit one. */
function toPcm16(sample: number) {
  const clamped = Math.min(1, Math.max(-1, sample));
  return Math.round(clamped < 0 ? clamped * -PCM16_MIN : clamped * PCM16_MAX);
}

/** The samples of a clip as floats in -1..1, its channels still interleaved. */
export function floatSamples({ pcm }: Pick<PcmClip, "pcm">) {
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const samples = new Float32Array(Math.floor(pcm.byteLength / BYTES_PER_SAMPLE));
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = view.getInt16(i * BYTES_PER_SAMPLE, true) / -PCM16_MIN;
  }
  return samples;
}

/** What a decoder answers, as 16-bit PCM; it throws when there is no sound. */
export function samplesToClip({
  channelData,
  samplesDecoded,
  sampleRate
}: {
  channelData: readonly Float32Array[];
  samplesDecoded: number;
  sampleRate: number;
}) {
  if (samplesDecoded === 0 || channelData.length === 0) {
    throw new Error("The audio holds no sound");
  }

  // Speech is mono: the decoder's channels are averaged, which keeps a mono clip as it was and halves a stereo one
  const pcm = new Uint8Array(samplesDecoded * BYTES_PER_SAMPLE);
  const view = new DataView(pcm.buffer);
  for (let frame = 0; frame < samplesDecoded; frame += 1) {
    const sum = channelData.reduce((total, samples) => total + (samples[frame] ?? 0), 0);
    view.setInt16(frame * BYTES_PER_SAMPLE, toPcm16(sum / channelData.length), true);
  }

  return {
    pcm,
    sampleRate,
    channels: 1
  } satisfies PcmClip;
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
function frameAt({ clip, milliseconds }: { clip: PcmClip; milliseconds: number }) {
  const frame = Math.round((milliseconds / MILLISECONDS_PER_SECOND) * clip.sampleRate);
  return Math.min(frameCount(clip), Math.max(0, frame));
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
