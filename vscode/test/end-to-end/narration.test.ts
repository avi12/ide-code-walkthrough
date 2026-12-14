import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { editor, focusRanges, startAnsweredHost, stepPanel, stepViews } from "@/vscode/test/end-to-end/harness.ts";
import type { Harness } from "@/vscode/test/end-to-end/harness.ts";
import { fake } from "@/vscode/test/vscode-mock.ts";

describe("a question answered with a walkthrough, end to end", () => {
  let harness: Harness;

  beforeEach(async () => {
    harness = await startAnsweredHost();
  });

  afterEach(() => {
    harness.host.dispose();
  });

  it("lights the sentence being spoken, and reveals it", async () => {
    await vi.waitFor(() => expect(editor().decorationCalls.length).toBeGreaterThan(0));
    stepPanel().webview.receive({
      type: "narrationFocus",
      sentence: 1
    });
    await vi.waitFor(() => expect(editor().revealed.at(-1)?.start.line).toBe(4));
    expect(focusRanges(editor()).at(-1)).toEqual([[4, 5]]);
    stepPanel().webview.receive({
      type: "narrationFocus",
      sentence: -1
    });
    await vi.waitFor(() => expect(focusRanges(editor()).at(-1)).toEqual([]));
  });

  it("narrates the step on request and posts the clip under the step's key", async () => {
    await vi.waitFor(() => expect(stepViews().length).toBeGreaterThan(0));
    stepPanel().webview.receive({ type: "narrate" });
    await vi.waitFor(() => expect(stepPanel().webview.postedOfType("narration")).toHaveLength(1));
    expect(harness.narration.texts).toEqual(["First sentence. Second sentence."]);
    expect(stepPanel().webview.postedOfType("narration")[0]).toMatchObject({
      type: "narration",
      data: {
        key: stepViews().at(-1)?.["key"],
        mimeType: "audio/mpeg",
        // The host plays it: the card gets the words and timing, not the audio
        audio: ""
      }
    });
    expect(harness.audio.loaded).toEqual([
      {
        clip: "step",
        audio: new Uint8Array([1, 2, 3])
      }
    ]);
  });

  it("plays, pauses and seeks the narration when the card asks, without the card playing anything", async () => {
    await vi.waitFor(() => expect(stepViews().length).toBeGreaterThan(0));
    stepPanel().webview.receive({
      type: "clipPlay",
      clip: "step"
    });
    stepPanel().webview.receive({
      type: "clipSeek",
      clip: "step",
      seconds: 1.5
    });
    expect(harness.audio.commands).toEqual([
      {
        type: "clipPlay",
        clip: "step"
      },
      {
        type: "clipSeek",
        clip: "step",
        seconds: 1.5
      }
    ]);
  });

  it("plays the narration itself and marks the spoken sentence in the thread", async () => {
    await vi.waitFor(() => expect(fake.threads).toHaveLength(1));
    stepPanel().webview.receive({ type: "narrate" });
    await vi.waitFor(() =>
      expect(harness.audio.commands).toContainEqual({
        type: "clipPlay",
        clip: "step"
      })
    );
    expect(fake.threads[0]?.contextValue).toContain("loaded");
  });
});
