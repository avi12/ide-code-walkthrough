import { describe, expect, it } from "vitest";

import { selectedLines, selectionQuestion } from "./ask-prefill.ts";

describe("ask prefill", () => {
  it("counts lines from 1", () => {
    expect(
      selectedLines({
        startLine: 0,
        endLine: 0,
        isEndAtLineStart: false
      })
    ).toEqual({
      start: 1,
      end: 1
    });
    expect(
      selectedLines({
        startLine: 2,
        endLine: 5,
        isEndAtLineStart: false
      })
    ).toEqual({
      start: 3,
      end: 6
    });
  });

  it("leaves out a line the selection only touches the start of", () => {
    expect(
      selectedLines({
        startLine: 2,
        endLine: 5,
        isEndAtLineStart: true
      })
    ).toEqual({
      start: 3,
      end: 5
    });
    expect(
      selectedLines({
        startLine: 2,
        endLine: 2,
        isEndAtLineStart: true
      })
    ).toEqual({
      start: 3,
      end: 3
    });
  });

  it("words the question for one line and for several", () => {
    expect(
      selectionQuestion({
        file: "src/a.ts",
        lines: {
          start: 4,
          end: 4
        }
      })
    ).toBe("How does this work? (src/a.ts, line 4)");
    expect(
      selectionQuestion({
        file: "src/a.ts",
        lines: {
          start: 4,
          end: 9
        }
      })
    ).toBe("How does this work? (src/a.ts, lines 4-9)");
  });
});
