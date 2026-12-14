import { describe, expect, it } from "vitest";

import { stepAt } from "@/shared/src/editor/step/step-fixture.ts";

import { highlightPlan } from "./highlight-plan.ts";

describe("highlightPlan", () => {
  const step = stepAt({
    start: 3,
    end: 6
  });

  it("lights the lines of the step as zero-based spans", () => {
    expect(
      highlightPlan({
        step,
        lineCount: 20,
        sentence: undefined
      })
    ).toEqual({
      whole: {
        startLine: 2,
        endLine: 5
      },
      focus: undefined
    });
  });

  it("adds the sentence's lines only when the sentence has its own", () => {
    expect(
      highlightPlan({
        step,
        lineCount: 20,
        sentence: 0
      }).focus
    ).toEqual({
      startLine: 2,
      endLine: 2
    });
    expect(
      highlightPlan({
        step,
        lineCount: 20,
        sentence: 1
      }).focus
    ).toBeUndefined();
  });

  it("clamps to a short file and has nothing for an empty one", () => {
    expect(
      highlightPlan({
        step,
        lineCount: 4,
        sentence: undefined
      }).whole
    ).toEqual({
      startLine: 2,
      endLine: 3
    });
    expect(
      highlightPlan({
        step,
        lineCount: 0,
        sentence: undefined
      }).whole
    ).toBeUndefined();
  });
});
