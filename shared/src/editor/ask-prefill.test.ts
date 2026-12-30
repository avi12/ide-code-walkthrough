import { describe, expect, it } from "vitest";

import { selectedLines, selectionQuestion } from "./ask-prefill.ts";

describe("ask prefill", () => {
  it.each([
    ["counts lines from 1", 0, 0, false, 1, 1],
    ["counts lines from 1", 2, 5, false, 3, 6],
    ["leaves out a line the selection only touches the start of", 2, 5, true, 3, 5],
    ["keeps the one line of an empty selection at its start", 2, 2, true, 3, 3]
  ])("%s: %i to %i", (_name, startLine, endLine, isEndAtLineStart, start, end) => {
    const lines = selectedLines({
      startLine,
      endLine,
      isEndAtLineStart
    });
    expect(lines).toEqual({
      start,
      end
    });
  });

  it.each([
    [4, "How does this work? (src/a.ts, line 4)"],
    [9, "How does this work? (src/a.ts, lines 4-9)"]
  ])("words the question for lines 4 to %i", (end, question) => {
    const asked = selectionQuestion({
      file: "src/a.ts",
      lines: {
        start: 4,
        end
      }
    });
    expect(asked).toBe(question);
  });
});
