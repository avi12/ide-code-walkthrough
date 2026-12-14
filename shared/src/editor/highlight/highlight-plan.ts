import type { WalkthroughStep } from "@/shared/src/index.ts";

import { focusLines, spanOf } from "./line-math.ts";
import type { LineSpan } from "./line-math.ts";

export interface HighlightPlan {
  readonly whole: LineSpan | undefined;
  /** Set only when the narrated sentence narrows the step to some of its lines. */
  readonly focus: LineSpan | undefined;
}

/** The lines to light for a step, and for the sentence being spoken on top of them. */
export function highlightPlan({
  step,
  lineCount,
  sentence
}: {
  step: WalkthroughStep;
  lineCount: number;
  sentence: number | undefined;
}) {
  const whole: LineSpan | undefined = spanOf({
    range: step.lines,
    lineCount
  });
  const focus: LineSpan | undefined =
    sentence !== undefined && step.focus[sentence] !== undefined
      ? spanOf({
          range: focusLines({
            step,
            sentence
          }),
          lineCount
        })
      : undefined;
  return {
    whole,
    focus
  } satisfies HighlightPlan;
}
