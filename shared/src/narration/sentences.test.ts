import { describe, expect, it } from "vitest";

import {
  buildSentenceTimeline,
  buildSubtitleSpans,
  focusForSentence,
  NOT_A_WORD,
  sentenceIndexAt,
  sentenceStartWords,
  skipTarget,
  wordIndexAt
} from "./sentences.ts";
import type { WordBoundary } from "./types.ts";

function word(text: string, textOffset: number, offsetMilliseconds = 0) {
  return {
    offsetMilliseconds,
    durationMilliseconds: 100,
    text,
    textOffset
  } satisfies WordBoundary;
}

function wordsOf(text: string, step = 500) {
  const words: WordBoundary[] = [];
  for (const match of text.matchAll(/\S+/g)) {
    words.push(word(match[0], match.index, words.length * step));
  }
  return words;
}

describe("buildSubtitleSpans", () => {
  it("splits text into words and the gaps between them", () => {
    expect(buildSubtitleSpans("Hi, there.", [word("Hi", 0), word("there", 4)])).toEqual([
      {
        text: "Hi",
        word: 0
      },
      {
        text: ", ",
        word: NOT_A_WORD
      },
      {
        text: "there",
        word: 1
      },
      {
        text: ".",
        word: NOT_A_WORD
      }
    ]);
  });

  it("finds a word by searching when its offset is wrong, and skips one that is missing", () => {
    const spans = buildSubtitleSpans("one two", [word("one", 5), word("zzz", 0), word("two", 99)]);
    expect(spans).toEqual([
      {
        text: "one",
        word: 0
      },
      {
        text: " ",
        word: NOT_A_WORD
      },
      {
        text: "two",
        word: 2
      }
    ]);
  });

  it("leaves the whole text as one span without timings", () => {
    expect(buildSubtitleSpans("plain", [])).toEqual([
      {
        text: "plain",
        word: NOT_A_WORD
      }
    ]);
  });

  it("joins back into the text", () => {
    const text = "Start on the left: the popup sends a request.";
    expect(
      buildSubtitleSpans(text, wordsOf(text))
        .map(span => span.text)
        .join("")
    ).toBe(text);
  });
});

describe("sentences", () => {
  const text = "First one here. Second (really) one! Third? Fourth\n\nfifth again.";
  const words = wordsOf(text);
  const spans = buildSubtitleSpans(text, words);
  const wordStarts = words.map(entry => entry.offsetMilliseconds);

  it("starts a sentence after . ! ? and a blank line", () => {
    const starts = sentenceStartWords(spans).map(index => words[index]?.text);
    expect(starts).toEqual(["First", "Second", "Third?", "Fourth", "fifth"]);
  });

  it("does not split inside a parenthesis or on a lone line break", () => {
    const single = "Hello (world.) Next\nline here.";
    const singleWords = wordsOf(single);
    const starts = sentenceStartWords(buildSubtitleSpans(single, singleWords)).map(index => singleWords[index]?.text);
    expect(starts).toEqual(["Hello", "Next"]);
  });

  it("maps playback time to a word and a sentence", () => {
    const timeline = buildSentenceTimeline(spans, wordStarts);
    expect(wordIndexAt(wordStarts, -1)).toBe(-1);
    expect(wordIndexAt(wordStarts, 0)).toBe(0);
    expect(wordIndexAt(wordStarts, 1200)).toBe(2);
    expect(sentenceIndexAt(timeline, wordStarts, -1)).toBe(-1);
    expect(sentenceIndexAt(timeline, wordStarts, 0)).toBe(0);
    expect(sentenceIndexAt(timeline, wordStarts, 1500)).toBe(1);
    expect(sentenceIndexAt(timeline, wordStarts, 999_999)).toBe(4);
  });

  it("leaves out sentences whose first word has no timing", () => {
    const timeline = buildSentenceTimeline(spans, [0, 500]);
    expect(timeline.sentenceWords).toEqual([0]);
    expect(timeline.sentenceStarts).toEqual([0]);
  });

  it("picks the focus line for the sentence being spoken", () => {
    expect(focusForSentence(["a", "b"], 1)).toBe("b");
    expect(focusForSentence(["a", "b"], -1)).toBeUndefined();
    expect(focusForSentence(["a"], 3)).toBeUndefined();
  });
});

describe("skipTarget", () => {
  const sentenceStarts = [0, 3000, 6000];

  it("goes forwards to the next sentence start, stopping at the last", () => {
    expect(
      skipTarget({
        sentenceStarts,
        now: 100,
        direction: 1
      })
    ).toBe(3000);
    expect(
      skipTarget({
        sentenceStarts,
        now: 3000,
        direction: 1
      })
    ).toBe(6000);
    expect(
      skipTarget({
        sentenceStarts,
        now: 7000,
        direction: 1
      })
    ).toBe(6000);
  });

  it("goes back to this sentence's start, or the previous one when it just began", () => {
    expect(
      skipTarget({
        sentenceStarts,
        now: 5000,
        direction: -1
      })
    ).toBe(3000);
    expect(
      skipTarget({
        sentenceStarts,
        now: 3500,
        direction: -1
      })
    ).toBe(0);
    expect(
      skipTarget({
        sentenceStarts,
        now: 10,
        direction: -1
      })
    ).toBe(0);
  });

  it("is 0 without sentences", () => {
    expect(
      skipTarget({
        sentenceStarts: [],
        now: 0,
        direction: 1
      })
    ).toBe(0);
    expect(
      skipTarget({
        sentenceStarts: [],
        now: 0,
        direction: -1
      })
    ).toBe(0);
  });
});
