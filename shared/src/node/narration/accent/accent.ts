// Which English a voice speaks, by its sound, for a voice whose company says nothing of it. Ported from avi/edge-plus
// (split-core/src/speech/accent.rs), where it was measured on 41 voices of known English.
// In "her" and "bird" America says an R and Britain doesn't. An R pulls the third resonance of the mouth from about
// 2,700 Hz down onto the second, and leaves the band where it was nearly empty
import type { PcmClip } from "@/shared/src/audio/pcm-clip.ts";
import { VoiceAccent } from "@/shared/src/narration/speech/types.ts";

import { framesOf, SAMPLE_RATE } from "./spectrum.ts";
import type { Frame } from "./spectrum.ts";

/** What a voice has to say to be told by: every vowel that carries stress stands before an R. */
export const ACCENT_TEXT =
  "Her nurse heard her. Bert heard her nurse murmur the first word. Her first bird heard thirty girls work.";

/** The first and the one after the last of the bands where a part of speech is heard. */
const Bands = {
  /** 150 to 1,100 Hz, where a vowel is loudest. */
  VOWEL: [0, 3],
  /** 1,100 to 2,300 Hz: the second resonance, and the third when it is pulled down. */
  SECOND_RESONANCE: [3, 5],
  /** 2,300 to 3,300 Hz: the third resonance of a vowel without an R. */
  THIRD_RESONANCE: [5, 6],
  /** From 3,300 Hz on, where an S or a T is loudest. */
  HISS: [6, 8]
} as const;

/** Only the stressed vowels are this near the voice at its loudest, as a logarithm. */
const VOWEL_RANGE = 3;
/** One frame in twenty is louder than "loudest", clicks being so. */
const LOUD_ONE_IN = 20;
/** The least energy of a vowel. That of silence is a hundredth of it, that of speech a hundred times. */
const LEAST_VOWEL_ENERGY = 1;
/** The fewest frames of vowels to judge by, a second of them. The text has more than two. */
const FEWEST_FRAMES = 100;
/** From here on the R is not said: the logarithm of the third resonance's share. */
const LEAST_WITHOUT_R = -3;
/** Up to here it is. What lies between is not told. */
const MOST_WITH_R = -4;

function total(energies: readonly number[]) {
  return energies.reduce((sum, energy) => sum + energy, 0);
}

function energyIn({ frame, bands: [first, end] }: { frame: Frame; bands: readonly [number, number] }) {
  return total(frame.slice(first, end));
}

/** Whether the frame is one of a stressed vowel. */
function isVowel({ frame, loudest }: { frame: Frame; loudest: number }) {
  const energy = energyIn({
    frame,
    bands: Bands.VOWEL
  });
  const hiss = energyIn({
    frame,
    bands: Bands.HISS
  });
  return Math.log(total(frame)) > loudest - VOWEL_RANGE && energy > LEAST_VOWEL_ENERGY && energy > hiss;
}

/** The accent of a voice that said `ACCENT_TEXT`; "unclear" where the sound does not tell. */
export function accentOf(speech: PcmClip) {
  if (speech.sampleRate !== SAMPLE_RATE) {
    return VoiceAccent.UNCLEAR;
  }

  const frames = framesOf(speech);
  const byLoudness = frames.map(frame => Math.log(total(frame))).toSorted((first, second) => first - second);
  const loudest = byLoudness.at(-Math.ceil(byLoudness.length / LOUD_ONE_IN)) ?? 0;
  const shares = frames
    .filter(frame =>
      isVowel({
        frame,
        loudest
      })
    )
    .map(frame => {
      const third = energyIn({
        frame,
        bands: Bands.THIRD_RESONANCE
      });
      const second = energyIn({
        frame,
        bands: Bands.SECOND_RESONANCE
      });
      return Math.log(third / second);
    })
    .toSorted((first, second) => first - second);
  const share = shares[Math.floor(shares.length / 2)];
  const isTooShort = share === undefined || shares.length < FEWEST_FRAMES;
  if (isTooShort) {
    return VoiceAccent.UNCLEAR;
  }

  if (share >= LEAST_WITHOUT_R) {
    return VoiceAccent.BRITISH;
  }

  return share <= MOST_WITH_R ? VoiceAccent.AMERICAN : VoiceAccent.UNCLEAR;
}
