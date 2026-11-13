import type { LineNumber, LineRange, ProjectPath, WalkthroughStep } from "@ide-code-walkthrough/shared";
import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";

import { focusLines, NO_SENTENCE, spanOf } from "./line-math.ts";

function range({ start, end }: { start: number; end: number }) {
  return {
    start: brand<LineNumber>(start),
    end: brand<LineNumber>(end)
  } satisfies LineRange;
}

const step: WalkthroughStep = {
  file: brand<ProjectPath>("a.ts"),
  lines: range({
    start: 10,
    end: 20
  }),
  title: "t",
  explanation: "e",
  mermaid: undefined,
  narration: "n",
  area: undefined,
  focus: [
    range({
      start: 10,
      end: 12
    }),
    range({
      start: 15,
      end: 15
    })
  ]
};

describe("spanOf", () => {
  it("turns 1-based inclusive lines into 0-based ones", () => {
    expect(
      spanOf({
        range: range({
          start: 3,
          end: 5
        }),
        lineCount: 100
      })
    ).toEqual({
      startLine: 2,
      endLine: 4
    });
  });

  it("clamps to the document", () => {
    expect(
      spanOf({
        range: range({
          start: 90,
          end: 200
        }),
        lineCount: 100
      })
    ).toEqual({
      startLine: 89,
      endLine: 99
    });
    expect(
      spanOf({
        range: range({
          start: 500,
          end: 600
        }),
        lineCount: 100
      })
    ).toEqual({
      startLine: 99,
      endLine: 99
    });
  });

  it("has no span in an empty document", () => {
    expect(
      spanOf({
        range: range({
          start: 1,
          end: 2
        }),
        lineCount: 0
      })
    ).toBeUndefined();
  });
});

describe("focusLines", () => {
  it("picks the sentence lines, else the whole step", () => {
    expect(
      focusLines({
        step,
        sentence: 1
      })
    ).toEqual(
      range({
        start: 15,
        end: 15
      })
    );
    expect(
      focusLines({
        step,
        sentence: 7
      })
    ).toEqual(step.lines);
    expect(
      focusLines({
        step,
        sentence: NO_SENTENCE
      })
    ).toEqual(step.lines);
  });
});
