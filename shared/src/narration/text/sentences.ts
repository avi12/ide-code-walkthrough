import type { WordBoundary } from "@/shared/src/narration/speech/types.ts";

export const NOT_A_WORD = -1;
export const SENTENCE_RESTART_MILLISECONDS = 1500;

const SENTENCE_END = /[.!?…]["')\]]*$/;
const SENTENCE_BREAK = /[.!?…]|\n\s*\n/;

/** A piece of the narrated text: one spoken word (its index in the clip's words) or the text between words. */
export interface SubtitleSpan {
  readonly text: string;
  readonly word: number;
}

function isWordSpan(span: SubtitleSpan) {
  return Number.isInteger(span.word) && span.word >= 0;
}

function locateWord({ text, word, from }: { text: string; word: WordBoundary; from: number }) {
  if (word.text === "") {
    return -1;
  }

  const isAtOffset = word.textOffset >= from && text.startsWith(word.text, word.textOffset);
  return isAtOffset ? word.textOffset : text.indexOf(word.text, from);
}

/**
 * Splits `text` into spans, one per spoken word plus the text between them, so a page can highlight each word as it
 * is spoken. A word that cannot be found is skipped (its timing still counts, it just has no span).
 */
export function buildSubtitleSpans({ text, words }: { text: string; words: readonly WordBoundary[] }) {
  const spans: SubtitleSpan[] = [];
  let position = 0;
  for (const [index, word] of words.entries()) {
    const start = locateWord({
      text,
      word,
      from: position
    });
    if (start < 0) {
      continue;
    }

    if (start > position) {
      spans.push({
        text: text.slice(position, start),
        word: NOT_A_WORD
      });
    }

    const end = start + word.text.length;
    spans.push({
      text: text.slice(start, end),
      word: index
    });
    position = end;
  }

  if (position < text.length) {
    spans.push({
      text: text.slice(position),
      word: NOT_A_WORD
    });
  }

  return spans;
}

/** The index of the first word of each sentence of the spoken text. */
export function sentenceStartWords(spans: readonly SubtitleSpan[]) {
  const words: number[] = [];
  let isSentenceStart = true;
  for (const span of spans) {
    if (isWordSpan(span)) {
      if (isSentenceStart) {
        words.push(span.word);
      }

      isSentenceStart = SENTENCE_END.test(span.text.trim());
    } else if (SENTENCE_BREAK.test(span.text)) {
      isSentenceStart = true;
    }
  }
  return words;
}

/** The last word whose start is at or before the time, or -1 before the first word. */
export function wordIndexAt({ starts, milliseconds }: { starts: readonly number[]; milliseconds: number }) {
  let low = 0;
  let high = starts.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if ((starts[middle] ?? Infinity) <= milliseconds) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
}

/** What a page needs to light one sentence at a time: where each sentence starts, as a word and as a time. */
export interface SentenceTimeline {
  readonly sentenceWords: readonly number[];
  readonly sentenceStarts: readonly number[];
}

/** Sentences whose first word has no timing are left out, so both lists stay the same length. */
export function buildSentenceTimeline({
  spans,
  wordStarts
}: {
  spans: readonly SubtitleSpan[];
  wordStarts: readonly number[];
}) {
  const sentenceWords = sentenceStartWords(spans).filter(word => wordStarts[word] !== undefined);
  const sentenceStarts = sentenceWords.map(word => wordStarts[word] ?? 0);
  return {
    sentenceWords,
    sentenceStarts
  } satisfies SentenceTimeline;
}

/** The sentence a word belongs to (its index into `sentenceWords`), or -1 before the first or with no word. */
export function sentenceIndexOfWord({
  sentenceWords,
  wordIndex
}: {
  sentenceWords: readonly number[];
  wordIndex: number;
}) {
  if (wordIndex < 0) {
    return -1;
  }

  return sentenceWords.findLastIndex(word => word <= wordIndex);
}

/** The sentence being spoken at a playback time, or -1 before the first. */
export function sentenceIndexAt({
  timeline,
  wordStarts,
  milliseconds
}: {
  timeline: SentenceTimeline;
  wordStarts: readonly number[];
  milliseconds: number;
}) {
  return sentenceIndexOfWord({
    sentenceWords: timeline.sentenceWords,
    wordIndex: wordIndexAt({
      starts: wordStarts,
      milliseconds
    })
  });
}

/** Which way a skip goes through the sentences. */
export const SkipDirection = {
  BACK: -1,
  FORWARD: 1
} as const;
export type SkipDirection = (typeof SkipDirection)[keyof typeof SkipDirection];

/** The time to jump to: forwards the next sentence start; backwards this sentence's start, or the previous one. */
export function skipTarget({
  sentenceStarts,
  now,
  direction
}: {
  sentenceStarts: readonly number[];
  now: number;
  direction: SkipDirection;
}) {
  if (direction > 0) {
    return sentenceStarts.find(start => start > now + 1) ?? sentenceStarts.at(-1) ?? 0;
  }

  const index = sentenceStarts.findLastIndex(start => start <= now);
  const current = sentenceStarts[index] ?? 0;
  const isEarly = index >= 0 && now - current < SENTENCE_RESTART_MILLISECONDS;
  return sentenceStarts[Math.max(0, isEarly ? index - 1 : index)] ?? 0;
}

/** The `focus` line range lit for a sentence: the one at the same index, else none. */
export function focusForSentence<T>({ focus, sentenceIndex }: { focus: readonly T[]; sentenceIndex: number }) {
  return (sentenceIndex < 0 ? undefined : focus[sentenceIndex]) satisfies T | undefined;
}
