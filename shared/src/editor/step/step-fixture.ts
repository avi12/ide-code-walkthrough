import { brand } from "@/shared/src/brand.ts";
import type { LineNumber, ProjectPath, WalkthroughStep } from "@/shared/src/index.ts";

function lines({ start, end }: { start: number; end: number }) {
  return {
    start: brand<LineNumber>(start),
    end: brand<LineNumber>(end)
  };
}

/** A step over lines `start` to `end` (1-based) of `file`, whose first sentence lights just its first line. */
export function stepAt({ start, end, file = "src/app.ts" }: { start: number; end: number; file?: string }) {
  return {
    file: brand<ProjectPath>(file),
    lines: lines({
      start,
      end
    }),
    title: "A step",
    explanation: "It explains.",
    mermaid: undefined,
    narration: "First sentence. Second sentence.",
    area: undefined,
    focus: [
      lines({
        start,
        end: start
      })
    ]
  } satisfies WalkthroughStep;
}
