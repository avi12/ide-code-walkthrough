import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isRecord } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import { lastState, startAnsweredHost, stepPanel, stepViews } from "@/vscode/test/end-to-end/harness.ts";
import type { Harness } from "@/vscode/test/end-to-end/harness.ts";
import { fieldOf } from "@/vscode/test/vscode-mock.ts";

describe("a question answered with a walkthrough, end to end", () => {
  let harness: Harness;

  beforeEach(async () => {
    harness = await startAnsweredHost();
  });

  afterEach(() => {
    harness.host.dispose();
  });

  it("sends the question to the agent with the project root and the walkthrough prompt", () => {
    expect(harness.backend.requests).toHaveLength(1);
    const [request] = harness.backend.requests;
    expect(request?.projectRoot).toBe("/work");
    expect(request?.prompt).toContain("How does login work?");
    expect(request?.resumeSessionId).toBeUndefined();
  });

  it("publishes the snapshot: the turns, the first step as current, the agent resolved", () => {
    const state = lastState(harness.chat);
    expect(state["isBusy"]).toBe(false);
    expect(state["cursor"]).toEqual({
      turn: 1,
      stepIndex: 0
    });
    expect(state["currentStepTitle"]).toBe("Entry");
    expect(state["agentName"]).toBe("Ollama (local)");
    const turns = state["turns"];
    expect(turns).toMatchObject([
      {
        role: "user",
        text: "How does login work?",
        walkthrough: null
      },
      {
        role: "agent",
        text: "Here is the picture.",
        walkthrough: {
          title: "How login works",
          steps: [{ title: "Entry" }, { title: "Then" }]
        }
      }
    ]);
  });

  it("shows busy progress while the agent works", () => {
    const busy = harness.chat.postedOfType("state").map(message => {
      const data = fieldOf({
        item: message,
        key: "data"
      });
      return isRecord(data) ? data : {};
    });
    expect(busy.find(state => state["isBusy"] === true)?.["progress"]).toBe("Asking ollama");
    expect(busy.some(state => state["progress"] === "Reading the code")).toBe(true);
    expect(busy.some(state => state["streamingText"] === "Here is")).toBe(true);
  });

  it("asks the agent again, resuming the same conversation, on a step reply", async () => {
    await vi.waitFor(() => expect(stepViews().length).toBeGreaterThan(0));
    stepPanel().webview.receive({
      type: "stepReply",
      text: "Why here?"
    });
    await vi.waitFor(() => expect(harness.backend.requests).toHaveLength(2));
    expect(harness.backend.requests[1]?.prompt).toContain("Why here?");
    expect(harness.backend.requests[1]?.prompt).toContain("src/app.ts");
  });

  it("keeps the finished chat in recents, opens it again and deletes it", async () => {
    await vi.waitFor(() => expect(lastState(harness.chat)["recents"]).toHaveLength(1));
    const recentsValue = lastState(harness.chat)["recents"];
    const recents = Array.isArray(recentsValue) ? recentsValue.filter(isRecord) : [];
    expect(recents[0]?.["title"]).toBe("How does login work?");
    harness.chat.receive({ type: "reset" });
    await vi.waitFor(() => expect(lastState(harness.chat)["turns"]).toEqual([]));
    harness.chat.receive({
      type: "openRecent",
      id: recents[0]?.["id"]
    });
    await vi.waitFor(() => expect(lastState(harness.chat)["stepCount"]).toBe(2));
    harness.chat.receive({
      type: "deleteRecent",
      id: recents[0]?.["id"]
    });
    await vi.waitFor(() => expect(lastState(harness.chat)["recents"]).toEqual([]));
  });

  it("clears every recent chat", async () => {
    await vi.waitFor(() => expect(lastState(harness.chat)["recents"]).toHaveLength(1));
    harness.chat.receive({ type: "clearRecents" });
    await vi.waitFor(() => expect(lastState(harness.chat)["recents"]).toEqual([]));
  });
});
