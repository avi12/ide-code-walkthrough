// Where a voice pauses, heard in its sound alone. Ported from avi/reverse-engineer-edge-tts (src/lib/word-timing)
import { floatSamples } from "@/shared/src/audio/index.ts";
import type { PcmClip } from "@/shared/src/audio/index.ts";

const FRAME_SECONDS = 0.01;
/** A frame this much quieter than the loud ones is silence. A breath stays under it, a soft consonant mostly doesn't. */
const SILENCE_RATIO = 0.04;
/** One frame in ten is louder than what counts as loud. */
const LOUD_ONE_IN = 10;
/** The sound stops for up to a tenth of a second inside a word too, before a P or a T. */
const MIN_PAUSE_FRAMES = 12;

export interface Pause {
  /** How much was spoken before it, itself and the pauses before it left out. */
  readonly spokenBefore: number;
  readonly duration: number;
}

export interface SpeechTimeline {
  /** From the first sound to the last, without the pauses. */
  readonly spokenSeconds: number;
  readonly pauses: readonly Pause[];
  /** When, in the audio, that much has been spoken. Where a pause lies, that is after it. */
  timeAt(spokenSeconds: number): number;
}

/** How loud each hundredth of a second is. */
function loudnessOf(clip: PcmClip) {
  const samples = floatSamples(clip);
  const frameLength = Math.round(clip.sampleRate * clip.channels * FRAME_SECONDS);
  return Array.from({ length: Math.floor(samples.length / frameLength) }, (_, frame) => {
    let energy = 0;
    for (let i = frame * frameLength; i < (frame + 1) * frameLength; i += 1) {
      energy += (samples[i] ?? 0) ** 2;
    }
    return Math.sqrt(energy / frameLength);
  });
}

/** Finds where the speech of a clip stops and goes on again. */
export function speechTimeline(clip: PcmClip) {
  const loudness = loudnessOf(clip);
  const loud = loudness.toSorted((first, second) => second - first)[Math.floor(loudness.length / LOUD_ONE_IN)] ?? 0;
  const isHeard = loudness.map(level => level > loud * SILENCE_RATIO);
  const first = Math.max(isHeard.indexOf(true), 0);
  const last = isHeard.lastIndexOf(true);
  const pauses: Pause[] = [];
  let spokenFrames = 0;
  let silentFrames = 0;
  for (let i = first; i <= last; i += 1) {
    if (isHeard[i] !== true) {
      silentFrames += 1;
      continue;
    }

    if (silentFrames >= MIN_PAUSE_FRAMES) {
      pauses.push({
        spokenBefore: spokenFrames * FRAME_SECONDS,
        duration: silentFrames * FRAME_SECONDS
      });
    } else {
      spokenFrames += silentFrames;
    }

    silentFrames = 0;
    spokenFrames += 1;
  }

  return {
    spokenSeconds: spokenFrames * FRAME_SECONDS,
    pauses,
    timeAt(spokenSeconds) {
      let time = first * FRAME_SECONDS + spokenSeconds;
      for (const { spokenBefore, duration } of pauses) {
        if (spokenBefore > spokenSeconds) {
          break;
        }

        time += duration;
      }
      return time;
    }
  } satisfies SpeechTimeline;
}
