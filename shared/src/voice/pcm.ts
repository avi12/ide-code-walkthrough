// 16-bit little-endian PCM conversions, ported from the reference client's pcm.ts.
import { LIVE_DEFAULTS } from "./live-types.ts";

const PCM16_MAX = 0x7fff;
const PCM16_MIN = -0x8000;
export const BYTES_PER_SAMPLE = 2;

export function floatToPcm16(samples: Float32Array) {
  return Int16Array.from(samples, sample => {
    const clamped = Math.min(1, Math.max(-1, sample));
    return Math.round(clamped < 0 ? clamped * -PCM16_MIN : clamped * PCM16_MAX);
  });
}

/** Reads little-endian samples; a trailing odd byte is ignored. */
export function pcm16ToFloat(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Float32Array.from({ length: Math.floor(bytes.length / BYTES_PER_SAMPLE) }, (_, index) => {
    const sample = view.getInt16(index * BYTES_PER_SAMPLE, true);
    return sample < 0 ? sample / -PCM16_MIN : sample / PCM16_MAX;
  });
}

export function pcm16Bytes(pcm: Int16Array) {
  const bytes = new Uint8Array(pcm.length * BYTES_PER_SAMPLE);
  const view = new DataView(bytes.buffer);
  for (const [index, sample] of pcm.entries()) {
    view.setInt16(index * BYTES_PER_SAMPLE, sample, true);
  }
  return bytes;
}

/** Averages each window down to `toRate`; audio already at or below it comes back as is. */
export function downsample({ samples, fromRate, toRate }: { samples: Float32Array; fromRate: number; toRate: number }) {
  if (fromRate <= toRate) {
    return samples;
  }

  const ratio = fromRate / toRate;
  return Float32Array.from({ length: Math.floor(samples.length / ratio) }, (_, outIndex) => {
    const start = Math.floor(outIndex * ratio);
    const end = Math.min(samples.length, Math.floor((outIndex + 1) * ratio));
    let sum = 0;
    for (let index = start; index < end; index += 1) {
      sum += samples[index] ?? 0;
    }
    return sum / Math.max(1, end - start);
  });
}

/** Any capture rate to the mic format the Live API takes: 16 kHz 16-bit little-endian PCM. */
export function toMicFormat({ bytes, fromRate }: { bytes: Uint8Array; fromRate: number }) {
  if (fromRate === LIVE_DEFAULTS.MIC_SAMPLE_RATE) {
    return bytes;
  }

  const samples = downsample({
    samples: pcm16ToFloat(bytes),
    fromRate,
    toRate: LIVE_DEFAULTS.MIC_SAMPLE_RATE
  });
  return pcm16Bytes(floatToPcm16(samples));
}

/** The root mean square of the samples, 0 (silence) to 1 (full scale). */
export function level(bytes: Uint8Array) {
  const samples = pcm16ToFloat(bytes);
  if (samples.length === 0) {
    return 0;
  }

  const sumOfSquares = samples.reduce((sum, sample) => sum + sample * sample, 0);
  return Math.sqrt(sumOfSquares / samples.length);
}
