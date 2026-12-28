import { frameCount } from "./pcm-clip.ts";
import type { PcmClip } from "./pcm-clip.ts";

// WSOLA (waveform similarity overlap-add): pieces of the sound are laid down closer together or further apart, each
// taken from where it continues the one before it best, so the speed changes and the pitch does not
const PIECES_PER_SECOND = 50;
/** How far from its place a piece may be taken, as a share of a piece: one period of a deep voice. */
const SEARCH_SHARE = 0.6;
/** The search looks at every fourth place and sample, then closely around the best. */
const COARSE_STEP = 4;
const PCM16_MAX = 0x7fff;
const PCM16_MIN = -0x8000;

interface Search {
  readonly samples: Int16Array;
  /** Where the sound of the piece before goes on. */
  readonly target: number;
  readonly length: number;
}

interface Candidate extends Search {
  readonly start: number;
  readonly step: number;
}

function difference({ samples, target, length, start, step }: Candidate) {
  let sum = 0;
  for (let i = 0; i < length; i += step) {
    sum += Math.abs((samples[target + i] ?? 0) - (samples[start + i] ?? 0));
  }
  return sum;
}

interface Range extends Search {
  readonly from: number;
  readonly to: number;
  readonly step: number;
}

function bestStart({ from, to, step, ...search }: Range) {
  let best = Math.max(0, from);
  let least = Number.POSITIVE_INFINITY;
  for (let start = best; start <= to; start += step) {
    const current = difference({
      ...search,
      start,
      step
    });
    if (current < least) {
      least = current;
      best = start;
    }
  }
  return best;
}

interface Neighbourhood extends Search {
  readonly place: number;
  readonly reach: number;
}

/** The place near `place` whose sound continues the target best. */
function similarStart({ place, reach, ...search }: Neighbourhood) {
  const rough = bestStart({
    ...search,
    from: place - reach,
    to: place + reach,
    step: COARSE_STEP
  });
  return bestStart({
    ...search,
    from: rough - COARSE_STEP,
    to: rough + COARSE_STEP,
    step: 1
  });
}

/** The clip's samples: its bytes may start at an odd address, which an `Int16Array` cannot share. */
function samplesOf({ pcm }: PcmClip) {
  return new Int16Array(pcm.slice().buffer, 0, Math.floor(pcm.length / Int16Array.BYTES_PER_ELEMENT));
}

/** A mono clip played `speed` times as fast, at the pitch it had. */
export function stretchTime({ clip, speed }: { clip: PcmClip; speed: number }) {
  const samples = samplesOf(clip);
  const length = Math.round(clip.sampleRate / PIECES_PER_SECOND);
  const reach = Math.round(length * SEARCH_SHARE);
  const stretched = new Int16Array(Math.round(frameCount(clip) / speed));
  let start = 0;
  // The first piece as it is, then each fades in over the end of the one before
  stretched.set(samples.subarray(0, Math.min(length, stretched.length)));
  for (let position = length; position < stretched.length; position += length) {
    const target = start + length;
    start = similarStart({
      samples,
      target,
      length,
      place: Math.round(position * speed),
      reach
    });
    const end = Math.min(length, stretched.length - position);
    for (let i = 0; i < end; i += 1) {
      const share = i / length;
      const mixed = (samples[target + i] ?? 0) * (1 - share) + (samples[start + i] ?? 0) * share;
      stretched[position + i] = Math.min(PCM16_MAX, Math.max(PCM16_MIN, Math.round(mixed)));
    }
  }
  return {
    ...clip,
    pcm: new Uint8Array(stretched.buffer)
  } satisfies PcmClip;
}
