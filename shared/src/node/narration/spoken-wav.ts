import { encodeWav, frameCount } from "@/shared/src/audio/index.ts";
import type { PcmClip } from "@/shared/src/audio/index.ts";
import { TICKS_PER_SECOND } from "@/shared/src/narration/index.ts";
import type { SpokenWord } from "@/shared/src/narration/index.ts";

import { ChunkOutcomeKind } from "./voice-client.ts";
import type { ChunkOutcome } from "./voice-client.ts";

/** For a service that sends no word timings: the words are spread over the audio by their letters, enough to time a cue. */
export function spreadWords({ text, durationTicks }: { text: string; durationTicks: number }) {
  const matches = [...text.matchAll(/\S+/g)];
  const letters = matches.reduce((total, match) => total + match[0].length, 0);
  if (letters === 0) {
    return [] satisfies SpokenWord[];
  }

  let passed = 0;
  return matches.map(match => {
    const word = {
      offsetTicks: Math.floor((passed / letters) * durationTicks),
      durationTicks: Math.floor((match[0].length / letters) * durationTicks),
      text: match[0],
      chunkOffset: match.index
    } satisfies SpokenWord;
    passed += match[0].length;
    return word;
  });
}

/** A decoded answer as the speech of `text`. */
export function spokenWav({ clip, text }: { clip: PcmClip; text: string }) {
  return {
    kind: ChunkOutcomeKind.SPOKEN,
    audio: encodeWav(clip),
    words: spreadWords({
      text,
      durationTicks: Math.floor((frameCount(clip) / clip.sampleRate) * TICKS_PER_SECOND)
    })
  } satisfies ChunkOutcome;
}
