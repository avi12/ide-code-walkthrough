import { describe, expect, it } from "vitest";

import { insertAtSelection } from "./insert-text.ts";

describe("insertAtSelection", () => {
  it("fills an empty box", () => {
    expect(
      insertAtSelection({
        selection: {
          value: "",
          selectionStart: 0,
          selectionEnd: 0
        },
        text: "hello"
      })
    ).toEqual({
      value: "hello",
      caret: 5
    });
  });

  it("puts spaces between it and the words around the caret", () => {
    expect(
      insertAtSelection({
        selection: {
          value: "why doesfail",
          selectionStart: 8,
          selectionEnd: 8
        },
        text: "the parser"
      })
    ).toEqual({
      value: "why does the parser fail",
      caret: 20
    });
  });

  it("replaces the selection and keeps existing spaces", () => {
    expect(
      insertAtSelection({
        selection: {
          value: "explain THIS please",
          selectionStart: 8,
          selectionEnd: 12
        },
        text: "the loader"
      })
    ).toEqual({
      value: "explain the loader please",
      caret: 18
    });
  });

  it("clamps a selection past the end", () => {
    expect(
      insertAtSelection({
        selection: {
          value: "ask",
          selectionStart: 9,
          selectionEnd: 9
        },
        text: "שלום"
      })
    ).toEqual({
      value: "ask שלום",
      caret: 8
    });
  });
});
