// When each word is spoken, for a service that sends only sound: the pauses heard in it are matched to the punctuation of
// the text, and the words between two of them are spread by how long they take to say. Nothing is asked of anybody.
// Ported from avi/reverse-engineer-edge-tts (src/lib/word-timing, measured in its research/word-timing.md)
import type { PcmClip } from "@/shared/src/audio/index.ts";
import { TICKS_PER_SECOND } from "@/shared/src/narration/index.ts";
import type { SpokenWord } from "@/shared/src/narration/index.ts";

import { speechTimeline } from "./speech-timeline.ts";
import type { SpeechTimeline } from "./speech-timeline.ts";
import { BreakKind, textRhythm } from "./text-rhythm.ts";
import type { TextRhythm } from "./text-rhythm.ts";

/** How far a stretch of speech strays from the length its text suggests: the variance, in seconds, for each second. */
const LENGTH_VARIANCE = 0.03;
/** What it costs to believe that a voice ran through a break. */
const MISSED_BREAK_COSTS = {
  [BreakKind.SENTENCE]: 5,
  [BreakKind.CLAUSE]: 0.7
} as const satisfies Record<BreakKind, number>;
/** What it costs to believe that a voice paused where the text has no break. */
const STRAY_PAUSE_COST_PER_SECOND = 10;
const MAX_STRAY_PAUSE_COST = 6;
/** How many breaks and pauses in a row may go unmatched. */
const MAX_SKIPPED = 8;

/** A place in the text and the moment in the speech where it is said. */
interface Anchor {
  readonly weight: number;
  readonly spoken: number;
}

interface Match extends Anchor {
  readonly cost: number;
  readonly previous?: Match;
}

const START: Match = {
  weight: 0,
  spoken: 0,
  cost: 0
};

/** Before each cost, what the ones ahead of it add up to; the last is the sum of all. */
function runningTotals(costs: readonly number[]) {
  const totals = [0];
  for (const cost of costs) {
    totals.push((totals.at(-1) ?? 0) + cost);
  }
  return totals;
}

function between({ totals, from, to }: { totals: readonly number[]; from: number; to: number }) {
  return (totals[to] ?? 0) - (totals[from] ?? 0);
}

function lengthCost({ from, to, pace }: { from: Anchor; to: Anchor; pace: number }) {
  const expected = (to.weight - from.weight) * pace;
  const difference = to.spoken - from.spoken - expected;
  return difference ** 2 / (2 * LENGTH_VARIANCE * Math.max(expected, LENGTH_VARIANCE));
}

/** The cheapest way through the breaks and the pauses, both in order: the places where a break is a pause, start and end included. */
function matchPauses({ rhythm, timeline }: { rhythm: TextRhythm; timeline: SpeechTimeline }) {
  const { breaks, weight } = rhythm;
  const { pauses, spokenSeconds } = timeline;
  const pace = spokenSeconds / weight;
  const missedBreaks = runningTotals(breaks.map(({ kind }) => MISSED_BREAK_COSTS[kind]));
  const strayPauses = runningTotals(
    pauses.map(({ duration }) => Math.min(duration * STRAY_PAUSE_COST_PER_SECOND, MAX_STRAY_PAUSE_COST))
  );
  /** By break, then by pause, each counted from 1: 0 is the start. */
  const matches: (Match | undefined)[][] = [[START]];

  function cheapestTo({ iBreak, iPause, anchor }: { iBreak: number; iPause: number; anchor: Anchor }) {
    let cheapest: Match | undefined;
    for (let i = Math.max(iBreak - 1 - MAX_SKIPPED, 0); i < iBreak; i += 1) {
      for (let j = Math.max(iPause - 1 - MAX_SKIPPED, 0); j < iPause; j += 1) {
        const previous = matches[i]?.[j];
        if (previous === undefined) {
          continue;
        }

        const missedCost = between({
          totals: missedBreaks,
          from: i,
          to: iBreak - 1
        });
        const strayCost = between({
          totals: strayPauses,
          from: j,
          to: iPause - 1
        });
        const stretchCost = lengthCost({
          from: previous,
          to: anchor,
          pace
        });
        const cost = previous.cost + missedCost + strayCost + stretchCost;
        if (cost < (cheapest?.cost ?? Infinity)) {
          cheapest = {
            ...anchor,
            cost,
            previous
          };
        }
      }
    }
    return cheapest;
  }

  for (const [i, { weightBefore }] of breaks.entries()) {
    matches.push([
      undefined,
      ...pauses.map(({ spokenBefore }, j) =>
        cheapestTo({
          iBreak: i + 1,
          iPause: j + 1,
          anchor: {
            weight: weightBefore,
            spoken: spokenBefore
          }
        })
      )
    ]);
  }
  const end = {
    weight,
    spoken: spokenSeconds
  };
  const last = cheapestTo({
    iBreak: breaks.length + 1,
    iPause: pauses.length + 1,
    anchor: end
  });
  const anchors: Anchor[] = [];
  // With more unmatched in a row than are tried, the words are spread from the start to the end
  for (
    let match: Match | undefined = last ?? {
      ...end,
      cost: 0,
      previous: START
    };
    match;
    match = match.previous
  ) {
    anchors.unshift(match);
  }
  return anchors;
}

/** The words of `text` and when each is said in `clip`, which is that text read aloud and nothing else. */
export function estimateWords({ text, clip }: { text: string; clip: PcmClip }) {
  const rhythm = textRhythm(text);
  if (rhythm.words.length === 0) {
    return [] satisfies SpokenWord[];
  }

  const timeline = speechTimeline(clip);
  const anchors = matchPauses({
    rhythm,
    timeline
  });
  return rhythm.words.map(word => {
    const from = anchors.findLast(anchor => anchor.weight <= word.weightBefore) ?? START;
    const to = anchors.find(anchor => anchor.weight > word.weightBefore) ?? from;
    const secondsPerWeight = to === from ? 0 : (to.spoken - from.spoken) / (to.weight - from.weight);
    const seconds = timeline.timeAt(from.spoken + (word.weightBefore - from.weight) * secondsPerWeight);
    return {
      offsetTicks: Math.round(seconds * TICKS_PER_SECOND),
      durationTicks: Math.round(word.weight * secondsPerWeight * TICKS_PER_SECOND),
      text: word.text,
      chunkOffset: word.start
    } satisfies SpokenWord;
  });
}
