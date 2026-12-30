import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { LineNumber, LineRange } from "@/shared/src/index.ts";

import { spanOf } from "./line-math.ts";

function spanIn({ start, end, lineCount }: { start: number; end: number; lineCount: number }) {
  const range: LineRange = {
    start: brand<LineNumber>(start),
    end: brand<LineNumber>(end)
  };
  return spanOf({
    range,
    lineCount
  });
}

describe("spanOf", () => {
  it.each([
    ["turns 1-based inclusive lines into 0-based ones", 3, 5, 2, 4],
    ["clamps the end to the document", 90, 200, 89, 99],
    ["clamps lines past the document to its last one", 500, 600, 99, 99]
  ])("%s", (_name, start, end, startLine, endLine) => {
    const span = spanIn({
      start,
      end,
      lineCount: 100
    });
    expect(span).toEqual({
      startLine,
      endLine
    });
  });

  it("has no span in an empty document", () => {
    const span = spanIn({
      start: 1,
      end: 2,
      lineCount: 0
    });
    expect(span).toBeUndefined();
  });
});
