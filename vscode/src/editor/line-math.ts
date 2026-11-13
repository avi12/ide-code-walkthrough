import type { LineRange, WalkthroughStep } from "@ide-code-walkthrough/shared";

/** A 0-based, inclusive run of whole lines, as the editor counts them. */
export interface LineSpan {
  readonly startLine: number;
  readonly endLine: number;
}

/** `range` (1-based, inclusive) clamped to a document of `lineCount` lines; undefined for an empty document. */
export function spanOf({ range, lineCount }: { range: LineRange; lineCount: number }) {
  if (lineCount <= 0) {
    return undefined;
  }

  const last = lineCount - 1;
  const startLine = Math.min(last, Math.max(0, range.start - 1));
  const endLine = Math.min(last, Math.max(startLine, range.end - 1));
  return {
    startLine,
    endLine
  } satisfies LineSpan | undefined;
}

export const NO_SENTENCE = -1;

/** The lines lit while sentence `sentence` is spoken: its `focus` entry, else the whole step. */
export function focusLines({ step, sentence }: { step: WalkthroughStep; sentence: number }) {
  if (sentence === NO_SENTENCE) {
    return step.lines;
  }

  return (step.focus[sentence] ?? step.lines) satisfies LineRange;
}
