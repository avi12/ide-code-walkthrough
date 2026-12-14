import { describe, expect, it } from "vitest";

import type { WordBoundary } from "@/shared/src/narration/speech/types.ts";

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

function word({
  text,
  textOffset,
  offsetMilliseconds = 0
}: {
  text: string;
  textOffset: number;
  offsetMilliseconds?: number;
}) {
  return {
    offsetMilliseconds,
    durationMilliseconds: 100,
    text,
    textOffset
  } satisfies WordBoundary;
}

function wordsOf({ text, step = 500 }: { text: string; step?: number }) {
  const words: WordBoundary[] = [];
  for (const match of text.matchAll(/\S+/g)) {
    words.push(
      word({
        text: match[0],
        textOffset: match.index,
        offsetMilliseconds: words.length * step
      })
    );
  }
  return words;
}

describe("buildSubtitleSpans", () => {
  it("splits text into words and the gaps between them", () => {
    expect(
      buildSubtitleSpans({
        text: "Hi, there.",
        words: [
          word({
            text: "Hi",
            textOffset: 0
          }),
          word({
            text: "there",
            textOffset: 4
          })
        ]
      })
    ).toEqual([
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
    const spans = buildSubtitleSpans({
      text: "one two",
      words: [
        word({
          text: "one",
          textOffset: 5
        }),
        word({
          text: "zzz",
          textOffset: 0
        }),
        word({
          text: "two",
          textOffset: 99
        })
      ]
    });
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
    expect(
      buildSubtitleSpans({
        text: "plain",
        words: []
      })
    ).toEqual([
      {
        text: "plain",
        word: NOT_A_WORD
      }
    ]);
  });

  it("joins back into the text", () => {
    const text = "Start on the left: the popup sends a request.";
    expect(
      buildSubtitleSpans({
        text,
        words: wordsOf({ text })
      })
        .map(span => span.text)
        .join("")
    ).toBe(text);
  });
});

describe("sentences", () => {
  const text = "First one here. Second (really) one! Third? Fourth\n\nfifth again.";
  const words = wordsOf({ text });
  const spans = buildSubtitleSpans({
    text,
    words
  });
  const wordStarts = words.map(entry => entry.offsetMilliseconds);

  it("starts a sentence after . ! ? and a blank line", () => {
    const starts = sentenceStartWords(spans).map(index => words[index]?.text);
    expect(starts).toEqual(["First", "Second", "Third?", "Fourth", "fifth"]);
  });

  it("does not split inside a parenthesis or on a lone line break", () => {
    const single = "Hello (world.) Next\nline here.";
    const singleWords = wordsOf({ text: single });
    const starts = sentenceStartWords(
      buildSubtitleSpans({
        text: single,
        words: singleWords
      })
    ).map(index => singleWords[index]?.text);
    expect(starts).toEqual(["Hello", "Next"]);
  });

  it("maps playback time to a word and a sentence", () => {
    const timeline = buildSentenceTimeline({
      spans,
      wordStarts
    });
    expect(
      wordIndexAt({
        starts: wordStarts,
        milliseconds: -1
      })
    ).toBe(-1);
    expect(
      wordIndexAt({
        starts: wordStarts,
        milliseconds: 0
      })
    ).toBe(0);
    expect(
      wordIndexAt({
        starts: wordStarts,
        milliseconds: 1200
      })
    ).toBe(2);
    expect(
      sentenceIndexAt({
        timeline,
        wordStarts,
        milliseconds: -1
      })
    ).toBe(-1);
    expect(
      sentenceIndexAt({
        timeline,
        wordStarts,
        milliseconds: 0
      })
    ).toBe(0);
    expect(
      sentenceIndexAt({
        timeline,
        wordStarts,
        milliseconds: 1500
      })
    ).toBe(1);
    expect(
      sentenceIndexAt({
        timeline,
        wordStarts,
        milliseconds: 999_999
      })
    ).toBe(4);
  });

  it("leaves out sentences whose first word has no timing", () => {
    const timeline = buildSentenceTimeline({
      spans,
      wordStarts: [0, 500]
    });
    expect(timeline.sentenceWords).toEqual([0]);
    expect(timeline.sentenceStarts).toEqual([0]);
  });

  it("picks the focus line for the sentence being spoken", () => {
    expect(
      focusForSentence({
        focus: ["a", "b"],
        sentenceIndex: 1
      })
    ).toBe("b");
    expect(
      focusForSentence({
        focus: ["a", "b"],
        sentenceIndex: -1
      })
    ).toBeUndefined();
    expect(
      focusForSentence({
        focus: ["a"],
        sentenceIndex: 3
      })
    ).toBeUndefined();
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
