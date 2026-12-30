import { describe, expect, it } from "vitest";

import { firstJsonText } from "./json.ts";

describe("firstJsonText", () => {
  it.each([
    ['Sure: {"a": [1, {"b": 2}]} and more }', '{"a": [1, {"b": 2}]}'],
    [String.raw`{"pattern": "say \"}\" now"} rest`, String.raw`{"pattern": "say \"}\" now"}`],
    [String.raw`{"folder": "C:\\"} "}"`, String.raw`{"folder": "C:\\"}`],
    ['{"cut": "off', undefined],
    ["nothing here", undefined]
  ])("takes the first value of %s", (content, text) => {
    expect(
      firstJsonText({
        content,
        openers: ["{"]
      })
    ).toBe(text);
  });
});
