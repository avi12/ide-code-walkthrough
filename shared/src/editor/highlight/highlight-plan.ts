import type { WalkthroughStep } from "@/shared/src/index.ts";

import { spanOf } from "./line-math.ts";

/**
 * The lines to light for a step, and for the sentence being spoken on top of them: `focus` is set only when the
 * sentence narrows the step to some of its lines.
 */
export function highlightPlan({
  step,
  lineCount,
  sentence
}: {
  step: WalkthroughStep;
  lineCount: number;
  sentence: number | undefined;
}) {
  const spoken = sentence === undefined ? undefined : step.focus[sentence];
  return {
    whole: spanOf({
      range: step.lines,
      lineCount
    }),
    focus:
      spoken &&
      spanOf({
        range: spoken,
        lineCount
      })
  };
}
