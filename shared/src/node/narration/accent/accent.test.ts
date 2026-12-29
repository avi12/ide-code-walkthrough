import { describe, expect, it } from "vitest";

import { samplesToClip } from "@/shared/src/audio/pcm-clip.ts";

import { accentOf } from "./accent.ts";

const SAMPLE_RATE = 24_000;
const SECONDS = 2;

function clipOf({
  length = SECONDS * SAMPLE_RATE,
  sampleAt
}: {
  length?: number;
  sampleAt: (index: number) => number;
}) {
  return samplesToClip({
    channelData: [Float32Array.from({ length }, (_, index) => sampleAt(index))],
    samplesDecoded: length,
    sampleRate: SAMPLE_RATE
  });
}

/** One vowel of a voice as deep as `pitch`, with the third of its resonances at `third`, both in Hz. */
function vowel({ pitch, third, length }: { pitch: number; third: number; length?: number }) {
  const resonances = [
    [500, 1],
    [1500, 0.3],
    [third, 0.2]
  ] as const;
  const harmonics = Array.from({ length: 29 }, (_, index) => {
    const hertz = (index + 1) * pitch;
    const height = resonances.reduce((sum, [middle, peak]) => sum + peak / (1 + ((hertz - middle) / 60) ** 2), 0);
    return {
      hertz,
      height: height / 10
    };
  });
  return clipOf({
    ...(length === undefined ? {} : { length }),
    sampleAt: index =>
      harmonics.reduce(
        (sum, { hertz, height }) => sum + height * Math.sin((2 * Math.PI * hertz * index) / SAMPLE_RATE),
        0
      )
  });
}

describe("the accent of a voice", () => {
  it("is told by whether the R is heard, in deep and high voices", () => {
    for (const pitch of [110, 210]) {
      const withR = vowel({
        pitch,
        third: 1700
      });
      const withoutR = vowel({
        pitch,
        third: 2700
      });
      expect([accentOf(withR), accentOf(withoutR)]).toEqual(["american", "british"]);
    }
  });

  it("stays unclear for too little speech, silence, and a hiss", () => {
    const short = vowel({
      pitch: 110,
      third: 2700,
      length: SAMPLE_RATE / 2
    });
    const silence = clipOf({ sampleAt: () => 0 });
    const hiss = clipOf({ sampleAt: index => [0.1, 0, -0.1, 0][index % 4] ?? 0 });
    expect([short, silence, hiss].map(accentOf)).toEqual(["unclear", "unclear", "unclear"]);
  });
});
