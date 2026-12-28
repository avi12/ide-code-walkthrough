import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { LineNumber, LineRange } from "@/shared/src/index.ts";

import { spanOf } from "./line-math.ts";

function range({ start, end }: { start: number; end: number }) {
  return {
    start: brand<LineNumber>(start),
    end: brand<LineNumber>(end)
  } satisfies LineRange;
}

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
