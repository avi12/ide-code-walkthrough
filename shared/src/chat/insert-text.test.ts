import { describe, expect, it } from "vitest";

import { insertAtSelection } from "./insert-text.ts";

describe("insertAtSelection", () => {
  it.each([
    ["fills an empty box", "", 0, 0, "hello", "hello", 5],
    ["spaces it from the words around", "why doesfail", 8, 8, "the parser", "why does the parser fail", 20],
    ["keeps existing spaces", "explain THIS please", 8, 12, "the loader", "explain the loader please", 18],
    ["clamps a selection past the end", "ask", 9, 9, "שלום", "ask שלום", 8]
  ])("%s", (_, value, selectionStart, selectionEnd, text, expected, caret) => {
    expect(
      insertAtSelection({
        selection: {
          value,
          selectionStart,
          selectionEnd
        },
        text
      })
    ).toEqual({
      value: expected,
      caret
    });
  });
});
