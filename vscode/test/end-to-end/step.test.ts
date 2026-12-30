import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { editor, focusRanges, lastState, startAnsweredHost, stepRanges } from "@/vscode/test/end-to-end/harness.ts";
import type { Harness } from "@/vscode/test/end-to-end/harness.ts";
import { fake } from "@/vscode/test/vscode-mock.ts";
import { ContextKey } from "@/vscode/utils/ids.ts";

describe("a question answered with a walkthrough, end to end", () => {
  let harness: Harness;

  beforeEach(async () => {
    harness = await startAnsweredHost();
  });

  afterEach(() => {
    harness.host.dispose();
  });

  it("opens the step's file, lights its lines and posts the step to the chat", async () => {
    await vi.waitFor(() => expect(editor().decorationCalls.length).toBeGreaterThan(0));
    expect(fake.recorded.opened).toContain("/work/src/app.ts");
    expect(stepRanges(editor()).at(-1)).toEqual([[2, 5]]);
    expect(focusRanges(editor())).toEqual([]);
    expect(harness.chat.dataOfType("step").at(-1)).toMatchObject({
      title: "Entry",
      location: "src/app.ts:3-6",
      index: 0,
      count: 2,
      isNarrationEnabled: true,
      isAutoPlay: false,
      mermaid: null
    });
  });

  it("moves to the next step on a page message and follows it in the editor and the chat", async () => {
    await vi.waitFor(() => expect(harness.chat.dataOfType("step").length).toBeGreaterThan(0));
    harness.chat.receive({ type: "next" });
    await vi.waitFor(() => expect(harness.chat.dataOfType("step").at(-1)?.["index"]).toBe(1));
    expect(harness.chat.dataOfType("step").at(-1)?.["title"]).toBe("Then");
    await vi.waitFor(() => expect(stepRanges(editor()).at(-1)).toEqual([[9, 11]]));
    expect(fake.recorded.contexts.get(ContextKey.CAN_NEXT)).toBe(false);
    expect(fake.recorded.contexts.get(ContextKey.CAN_PREVIOUS)).toBe(true);
    harness.chat.receive({
      type: "goTo",
      turn: 1,
      stepIndex: 0
    });
    await vi.waitFor(() => expect(harness.chat.dataOfType("step").at(-1)?.["index"]).toBe(0));
  });

  it("shows the step as a comment thread below its lines, and removes it on reset", async () => {
    await vi.waitFor(() => expect(fake.threads).toHaveLength(1));
    const [thread] = fake.threads;
    expect([thread?.range.start.line, thread?.range.end.line]).toEqual([2, 5]);
    expect(thread?.label).toContain("Entry");
    expect(thread?.contextValue).toContain("paused");
    harness.chat.receive({ type: "reset" });
    await vi.waitFor(() => expect(thread?.isDisposed).toBe(true));
  });

  it("clears the editor when the chat is reset", async () => {
    await vi.waitFor(() => expect(harness.chat.dataOfType("step").length).toBeGreaterThan(0));
    harness.chat.receive({ type: "reset" });
    await vi.waitFor(() => expect(lastState(harness.chat)["cursor"]).toBeNull());
    expect(editor().decorationCalls.at(-1)?.ranges).toEqual([]);
  });

  it("shows the step again on request, and resends it when the chat page reloads", async () => {
    await vi.waitFor(() => expect(harness.chat.dataOfType("step").length).toBeGreaterThan(0));
    const before = harness.chat.dataOfType("step").length;
    harness.chat.receive({ type: "ready" });
    await vi.waitFor(() => expect(harness.chat.dataOfType("step").length).toBeGreaterThan(before));
  });
});
