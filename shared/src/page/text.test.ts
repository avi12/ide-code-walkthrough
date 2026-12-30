import { describe, expect, it } from "vitest";

import { agoText, areaHue, isSendKey, splitStreaming, streamingNote } from "./text.ts";

describe("areaHue", () => {
  it("is stable and within a turn of the wheel", () => {
    expect(areaHue("Content script")).toBe(areaHue("Content script"));
    expect(areaHue("Content script")).toBeLessThan(360);
    expect(areaHue("A")).not.toBe(areaHue("B"));
  });
});

describe("agoText", () => {
  const now = 10 * 86_400_000;
  it.each([
    [2 * 3_600_000, "2 hours ago"],
    [86_400_000, "yesterday"],
    [5_000, "this minute"]
  ])("words the largest whole unit of %i ms", (elapsed, words) => {
    const text = agoText({
      time: now - elapsed,
      now,
      locale: "en"
    });
    expect(text).toBe(words);
  });
});

describe("splitStreaming", () => {
  it("passes plain prose through", () => {
    expect(splitStreaming("hello")).toEqual({
      prose: "hello",
      stepsSoFar: undefined
    });
  });

  it("hides the walkthrough JSON and counts its steps", () => {
    const text = 'Intro\n```walkthrough\n{"steps":[{"startLine":1},{"startLine":5}';
    expect(splitStreaming(text)).toEqual({
      prose: "Intro\n",
      stepsSoFar: 2
    });
    expect(streamingNote(2)).toBe("Writing the walkthrough: 2 steps so far");
    expect(streamingNote(0)).toBe("Writing the walkthrough");
  });
});

describe("isSendKey", () => {
  it.each([
    ["Enter", false, false, true],
    ["Enter", true, false, false],
    ["Enter", false, true, false],
    ["a", false, false, false]
  ])("sends on plain Enter only: %s, shift %s, composing %s", (key, shiftKey, isComposing, isSent) => {
    const isSending = isSendKey({
      key,
      shiftKey,
      isComposing
    });
    expect(isSending).toBe(isSent);
  });
});
