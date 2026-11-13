import type { LineNumber, LineRange, ProjectPath, WalkthroughStep } from "@ide-code-walkthrough/shared";
import { describe, expect, it } from "vitest";

import { focusLines, NO_SENTENCE, spanOf } from "./line-math.ts";

function range(start: number, end: number) {
  return {
    start: start as LineNumber,
    end: end as LineNumber
  } satisfies LineRange;
}

const step: WalkthroughStep = {
  file: "a.ts" as ProjectPath,
  lines: range(10, 20),
  title: "t",
  explanation: "e",
  mermaid: undefined,
  narration: "n",
  area: undefined,
  focus: [range(10, 12), range(15, 15)]
};

describe("spanOf", () => {
  it("turns 1-based inclusive lines into 0-based ones", () => {
    expect(spanOf(range(3, 5), 100)).toEqual({
      startLine: 2,
      endLine: 4
    });
  });

  it("clamps to the document", () => {
    expect(spanOf(range(90, 200), 100)).toEqual({
      startLine: 89,
      endLine: 99
    });
    expect(spanOf(range(500, 600), 100)).toEqual({
      startLine: 99,
      endLine: 99
    });
  });

  it("has no span in an empty document", () => {
    expect(spanOf(range(1, 2), 0)).toBeUndefined();
  });
});

describe("focusLines", () => {
  it("picks the sentence lines, else the whole step", () => {
    expect(focusLines(step, 1)).toEqual(range(15, 15));
    expect(focusLines(step, 7)).toEqual(step.lines);
    expect(focusLines(step, NO_SENTENCE)).toEqual(step.lines);
  });
});
