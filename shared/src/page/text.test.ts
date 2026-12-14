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
  it("words the largest whole unit", () => {
    expect(
      agoText({
        time: now - 2 * 3_600_000,
        now,
        locale: "en"
      })
    ).toBe("2 hours ago");
    expect(
      agoText({
        time: now - 86_400_000,
        now,
        locale: "en"
      })
    ).toBe("yesterday");
    expect(
      agoText({
        time: now - 5_000,
        now,
        locale: "en"
      })
    ).toBe("this minute");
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
  it("sends on plain Enter only", () => {
    expect(
      isSendKey({
        key: "Enter",
        shiftKey: false,
        isComposing: false
      })
    ).toBe(true);
    expect(
      isSendKey({
        key: "Enter",
        shiftKey: true,
        isComposing: false
      })
    ).toBe(false);
    expect(
      isSendKey({
        key: "Enter",
        shiftKey: false,
        isComposing: true
      })
    ).toBe(false);
    expect(
      isSendKey({
        key: "a",
        shiftKey: false,
        isComposing: false
      })
    ).toBe(false);
  });
});
