// How loud each of eight bands of a sound is, a hundred times a second. Ported from avi/edge-plus
// (split-core/src/speech/spectrum.rs)
import { frameCount } from "@/shared/src/audio/pcm-clip.ts";
import type { PcmClip } from "@/shared/src/audio/pcm-clip.ts";

/** The one rate the bands are laid out for, and the one Google speaks in. */
export const SAMPLE_RATE = 24_000;
/** From one frame to the next. */
const HOP_SAMPLES = 240;
const WINDOW_SAMPLES = 512;
/** The first window starts this long before the sound, so that it lies around its frame. */
const LEAD_SAMPLES = (WINDOW_SAMPLES - HOP_SAMPLES) / 2;
/** Where the bands end, in Hz. Below the first is the hum that some voices have in their pauses. */
const BAND_EDGES = [150, 400, 700, 1100, 1600, 2300, 3300, 4800, 7500];
/** Added to every band: silence is as loud as this, not infinitely quiet. */
const QUIETEST = 1e-3;
const PCM16_RANGE = 0x80_00;
const BYTES_PER_SAMPLE = 2;

/** The energy in each band during 10 ms of the sound. */
export type Frame = readonly number[];

/** One frequency of the transform: what to weigh a window's samples with to find how much of it there is. */
function frequencyOf(index: number) {
  const hertz = (index * SAMPLE_RATE) / WINDOW_SAMPLES;
  const turn = (2 * Math.PI) / WINDOW_SAMPLES;
  function hann(place: number) {
    return (1 - Math.cos((2 * Math.PI * place) / (WINDOW_SAMPLES - 1))) / 2;
  }
  return {
    band: BAND_EDGES.findLastIndex(edge => edge <= hertz),
    cosines: Float32Array.from({ length: WINDOW_SAMPLES }, (_, place) => hann(place) * Math.cos(turn * index * place)),
    sines: Float32Array.from({ length: WINDOW_SAMPLES }, (_, place) => hann(place) * Math.sin(turn * index * place))
  };
}

/** The frames of a mono clip at `SAMPLE_RATE`. */
export function framesOf(clip: PcmClip) {
  const count = frameCount(clip);
  const view = new DataView(clip.pcm.buffer, clip.pcm.byteOffset, clip.pcm.byteLength);
  const samples = new Float32Array(LEAD_SAMPLES + count + WINDOW_SAMPLES);
  for (let i = 0; i < count; i += 1) {
    samples[LEAD_SAMPLES + i] = view.getInt16(i * BYTES_PER_SAMPLE, true) / PCM16_RANGE;
  }

  const bandCount = BAND_EDGES.length - 1;
  const frequencies = Array.from({ length: WINDOW_SAMPLES / 2 }, (_, index) => frequencyOf(index)).filter(
    ({ band }) => band >= 0 && band < bandCount
  );
  return Array.from({ length: Math.floor(count / HOP_SAMPLES) }, (_, index) => {
    const window = samples.subarray(index * HOP_SAMPLES, index * HOP_SAMPLES + WINDOW_SAMPLES);
    const energies = Array.from({ length: bandCount }, () => QUIETEST);
    for (const { band, cosines, sines } of frequencies) {
      let real = 0;
      let imaginary = 0;
      for (let i = 0; i < WINDOW_SAMPLES; i += 1) {
        const sample = window[i] ?? 0;
        real += sample * (cosines[i] ?? 0);
        imaginary += sample * (sines[i] ?? 0);
      }
      energies[band] = (energies[band] ?? 0) + real * real + imaginary * imaginary;
    }
    return energies satisfies Frame;
  });
}
