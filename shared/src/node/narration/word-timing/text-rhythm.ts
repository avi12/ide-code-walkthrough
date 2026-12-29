// How a text will sound: how long its words take to say, and where a voice is likely to pause. Ported from
// avi/reverse-engineer-edge-tts (src/lib/word-timing/spoken-text.ts)

/** How long a character takes to say, next to a letter of an alphabet: by ear and by measurement. */
const CHARACTER_WEIGHTS = [
  {
    pattern: /\p{Nd}/u,
    weight: 4
  },
  {
    pattern: /\p{Script=Han}/u,
    weight: 3
  },
  {
    pattern: /[\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u,
    weight: 2
  },
  {
    pattern: /\p{M}/u,
    weight: 0
  }
] as const;
const LETTER_WEIGHT = 1;
/** Even a short word takes a while. */
const WORD_WEIGHT = 1;
/** Read letter by letter. */
const ABBREVIATION = /^\p{Lu}{2,5}$/u;
const ABBREVIATION_LETTER_WEIGHT = 3;

const SENTENCE_END = /[.!?…\n。！？।؟]/u;
const CLAUSE_END = /[,;:()"“”،؛、，；：]|\s\p{Pd}\s|[\u2013\u2014]/u;

export const BreakKind = {
  SENTENCE: "sentence",
  CLAUSE: "clause"
} as const;
export type BreakKind = (typeof BreakKind)[keyof typeof BreakKind];

export interface WeighedWord {
  readonly text: string;
  /** Where it sits in the text. */
  readonly start: number;
  readonly weight: number;
  /** What the words before it weigh together. */
  readonly weightBefore: number;
}

/** A place between two words where a voice is likely to pause. */
export interface TextBreak {
  readonly kind: BreakKind;
  readonly weightBefore: number;
}

export interface TextRhythm {
  readonly words: readonly WeighedWord[];
  readonly breaks: readonly TextBreak[];
  /** What all the words weigh together. */
  readonly weight: number;
}

function weightOf(word: string) {
  if (ABBREVIATION.test(word)) {
    return WORD_WEIGHT + word.length * ABBREVIATION_LETTER_WEIGHT;
  }

  let weight = WORD_WEIGHT;
  for (const character of word) {
    weight += CHARACTER_WEIGHTS.find(({ pattern }) => pattern.test(character))?.weight ?? LETTER_WEIGHT;
  }
  return weight;
}

function breakIn(between: string) {
  if (SENTENCE_END.test(between)) {
    return BreakKind.SENTENCE;
  }

  return CLAUSE_END.test(between) ? BreakKind.CLAUSE : undefined;
}

/** The words of a text, also of a language that writes no spaces, and the breaks its punctuation makes. */
export function textRhythm(text: string) {
  const words: WeighedWord[] = [];
  const breaks: TextBreak[] = [];
  let weightBefore = 0;
  let previousEnd = 0;
  const segments = new Intl.Segmenter(undefined, { granularity: "word" }).segment(text);
  for (const { segment, index, isWordLike = false } of segments) {
    if (!isWordLike) {
      continue;
    }

    const kind = words.length === 0 ? undefined : breakIn(text.slice(previousEnd, index));
    if (kind !== undefined) {
      breaks.push({
        kind,
        weightBefore
      });
    }

    const weight = weightOf(segment);
    words.push({
      text: segment,
      start: index,
      weight,
      weightBefore
    });
    weightBefore += weight;
    previousEnd = index + segment.length;
  }
  return {
    words,
    breaks,
    weight: weightBefore
  } satisfies TextRhythm;
}
