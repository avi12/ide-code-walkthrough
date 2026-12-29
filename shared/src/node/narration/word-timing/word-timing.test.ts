import { describe, expect, it } from "vitest";

import { samplesToClip } from "@/shared/src/audio/index.ts";
import { TICKS_PER_SECOND } from "@/shared/src/narration/index.ts";

import { estimateWords } from "./estimate-words.ts";

const SAMPLE_RATE = 8000;
const TONE_HERTZ = 200;

/** Sound and silence in turn, each so many seconds long, starting with sound. */
function clipOf(durations: readonly number[]) {
  const samples = durations.flatMap((seconds, i) =>
    Array.from({ length: Math.round(seconds * SAMPLE_RATE) }, (_, sample) =>
      i % 2 === 0 ? Math.sin((2 * Math.PI * TONE_HERTZ * sample) / SAMPLE_RATE) : 0
    )
  );
  return samplesToClip({
    channelData: [Float32Array.from(samples)],
    samplesDecoded: samples.length,
    sampleRate: SAMPLE_RATE
  });
}

/** When each word of `text` starts, in seconds. */
function startsOf({ text, durations }: { text: string; durations: readonly number[] }) {
  const words = estimateWords({
    text,
    clip: clipOf(durations)
  });
  return new Map(words.map(word => [word.text, word.offsetTicks / TICKS_PER_SECOND]));
}

describe("the words of a service that sends only sound", () => {
  it("start a sentence where the voice goes on after the pause before it", () => {
    const starts = startsOf({
      text: "The lights went out early. Nobody noticed.",
      // The first sentence is said slower than its length tells
      durations: [2, 0.6, 0.8]
    });
    expect(starts.get("The")).toBeCloseTo(0, 1);
    expect(starts.get("Nobody")).toBeCloseTo(2.6, 1);
  });

  it("are not misled by a pause in the middle of a sentence", () => {
    const starts = startsOf({
      text: "Seven hundred people came to the opening. Everyone stayed until the evening.",
      durations: [0.9, 0.15, 1.1, 0.7, 2]
    });
    expect(starts.get("Everyone")).toBeCloseTo(2.85, 1);
  });

  it("are found in a language written without spaces", () => {
    const starts = startsOf({
      text: "现在没有人住在那里。每天晚上灯都会亮起来。",
      durations: [1.6, 0.5, 1.8]
    });
    expect(starts.get("每天")).toBeCloseTo(2.1, 1);
  });

  it("say where they sit in the text, without its punctuation, and never go back in time", () => {
    const text = "Well, it's “done”. Next: line 42!";
    const words = estimateWords({
      text,
      clip: clipOf([1, 0.3, 1])
    });
    expect(words.map(word => word.text)).toEqual(["Well", "it's", "done", "Next", "line", "42"]);
    expect(words.map(({ chunkOffset, text: word }) => text.slice(chunkOffset, chunkOffset + word.length))).toEqual(
      words.map(word => word.text)
    );
    const offsets = words.map(word => word.offsetTicks);
    expect(offsets).toEqual(offsets.toSorted((first, second) => first - second));
  });

  it("are none in a text without words, and all there in a clip of silence or with far more pauses than breaks", () => {
    expect(
      estimateWords({
        text: "...",
        clip: clipOf([1])
      })
    ).toEqual([]);
    for (const durations of [[0, 1], Array.from({ length: 41 }, () => 0.2)]) {
      const starts = [
        ...startsOf({
          text: "Hello there",
          durations
        }).values()
      ];
      expect(starts).toHaveLength(2);
      expect(starts.every(Number.isFinite)).toBe(true);
    }
  });
});
