import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isRecord } from "@/shared/src/walkthrough/fenced-blocks.ts";
import { WalkthroughHost } from "@/vscode/src/host/walkthrough-host.ts";

import {
  APP_LINES,
  asExtensionContext,
  attachChat,
  fakeBackend,
  fakeNarration,
  holdingBackend,
  registryFor,
  WALKTHROUGH_ANSWER
} from "./support.ts";
import type { FakeBackend } from "./support.ts";
import { fake, FakeContext, fieldOf } from "./vscode-mock.ts";
import type { FakeTextEditor, FakeWebview } from "./vscode-mock.ts";

interface Harness {
  readonly host: WalkthroughHost;
  readonly chat: FakeWebview;
  readonly backend: FakeBackend;
  readonly narration: ReturnType<typeof fakeNarration>;
}

function startHost() {
  fake.reset();
  fake.setConfig({
    key: "agent",
    value: "ollama"
  });
  fake.addFile({
    path: "/work/src/app.ts",
    lines: APP_LINES
  });
  const backend = fakeBackend({ answer: WALKTHROUGH_ANSWER });
  const narration = fakeNarration();
  const host = new WalkthroughHost(asExtensionContext(new FakeContext()), {
    registry: registryFor(backend),
    narration
  });
  currentChat = attachChat(host);
  return {
    host,
    chat: currentChat,
    backend,
    narration
  } satisfies Harness;
}

function lastState(chat: FakeWebview) {
  const states = chat.postedOfType("state");
  const last = states.at(-1);
  if (typeof last !== "object" || last === null) {
    throw new Error("The chat got no state");
  }

  const data: unknown = fieldOf({
    item: last,
    key: "data"
  });
  if (typeof data !== "object" || data === null) {
    throw new Error("The state has no data");
  }

  return Object.fromEntries(Object.entries(data));
}

/** Step messages now go to the chat view; this is the chat of the host `startHost` made last. */
let currentChat: FakeWebview | undefined;
function stepPanel() {
  if (currentChat === undefined) {
    throw new Error("No chat was attached");
  }

  return { webview: currentChat };
}

function stepViews() {
  return stepPanel()
    .webview.postedOfType("step")
    .map(message => {
      const data: unknown = fieldOf({
        item: message,
        key: "data"
      });
      return typeof data === "object" && data !== null ? Object.fromEntries(Object.entries(data)) : {};
    });
}

/** The editor the latest step opened in. */
function editor() {
  const latest = fake.editors.at(-1);
  if (latest === undefined) {
    throw new Error("No editor was opened");
  }

  return latest;
}

function isStepDecoration(options: Readonly<Record<string, unknown>>) {
  return options["border"] === undefined;
}

function stepRanges(target: FakeTextEditor) {
  return target.decorationCalls
    .filter(call => isStepDecoration(call.options))
    .map(call => call.ranges.map(range => [range.start.line, range.end.line]));
}

function focusRanges(target: FakeTextEditor) {
  return target.decorationCalls
    .filter(call => !isStepDecoration(call.options))
    .map(call => call.ranges.map(range => [range.start.line, range.end.line]));
}

describe("a question answered with a walkthrough, end to end", () => {
  let harness: Harness;

  beforeEach(async () => {
    harness = startHost();
    harness.chat.receive({ type: "ready" });
    harness.chat.receive({
      type: "ask",
      text: "How does login work?"
    });
    await vi.waitFor(() => expect(lastState(harness.chat)["stepCount"]).toBe(2));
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

  it("opens the step's file, lights its lines and posts the step to the chat", async () => {
    await vi.waitFor(() => expect(editor().decorationCalls.length).toBeGreaterThan(0));
    expect(fake.recorded.opened).toContain("/work/src/app.ts");
    expect(stepRanges(editor()).at(-1)).toEqual([[2, 5]]);
    expect(focusRanges(editor()).at(-1)).toEqual([]);
    expect(fake.panels).toHaveLength(0);
    expect(stepViews().at(-1)).toMatchObject({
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
    await vi.waitFor(() => expect(stepViews().length).toBeGreaterThan(0));
    harness.chat.receive({ type: "next" });
    await vi.waitFor(() => expect(stepViews().at(-1)?.["index"]).toBe(1));
    expect(stepViews().at(-1)?.["title"]).toBe("Then");
    await vi.waitFor(() => expect(stepRanges(editor()).at(-1)).toEqual([[9, 11]]));
    expect(fake.recorded.contexts.get("codeWalkthrough.canNext")).toBe(false);
    expect(fake.recorded.contexts.get("codeWalkthrough.canPrevious")).toBe(true);
    harness.chat.receive({
      type: "goTo",
      turn: 1,
      stepIndex: 0
    });
    await vi.waitFor(() => expect(stepViews().at(-1)?.["index"]).toBe(0));
  });

  it("lights the sentence being spoken, and reveals it", async () => {
    await vi.waitFor(() => expect(editor().decorationCalls.length).toBeGreaterThan(0));
    stepPanel().webview.receive({
      type: "narrationFocus",
      sentence: 1
    });
    expect(focusRanges(editor()).at(-1)).toEqual([[4, 5]]);
    expect(editor().revealed.at(-1)?.start.line).toBe(4);
    stepPanel().webview.receive({
      type: "narrationFocus",
      sentence: -1
    });
    expect(focusRanges(editor()).at(-1)).toEqual([]);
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
        audio: "AQID"
      }
    });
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

  it("clears the editor when the chat is reset", async () => {
    await vi.waitFor(() => expect(stepViews().length).toBeGreaterThan(0));
    harness.chat.receive({ type: "reset" });
    await vi.waitFor(() => expect(lastState(harness.chat)["cursor"]).toBeNull());
    expect(editor().decorationCalls.at(-1)?.ranges).toEqual([]);
  });

  it("shows the step again on request, and resends it when the chat page reloads", async () => {
    await vi.waitFor(() => expect(stepViews().length).toBeGreaterThan(0));
    const before = stepViews().length;
    harness.chat.receive({ type: "ready" });
    await vi.waitFor(() => expect(stepViews().length).toBeGreaterThan(before));
    expect(fake.panels).toHaveLength(0);
  });
});

describe("failures and edge cases", () => {
  it("says so in the chat when the agent fails", async () => {
    fake.reset();
    fake.setConfig({
      key: "agent",
      value: "ollama"
    });
    const failing = fakeBackend({
      answer: "",
      failure: "boom"
    });
    const host = new WalkthroughHost(asExtensionContext(new FakeContext()), {
      registry: registryFor(failing),
      narration: fakeNarration()
    });
    const chat = attachChat(host);
    chat.receive({
      type: "ask",
      text: "q"
    });
    await vi.waitFor(() => expect(lastState(chat)["isBusy"]).toBe(false));
    await vi.waitFor(() => expect(JSON.stringify(lastState(chat)["turns"])).toContain("The agent failed: boom"));
    host.dispose();
  });

  it("warns when a step's file is not in the workspace", async () => {
    const { host, chat } = startHost();
    fake.files.clear();
    chat.receive({
      type: "ask",
      text: "q"
    });
    await vi.waitFor(() => expect(fake.recorded.warnings).toContain("Walkthrough step file not found: src/app.ts"));
    host.dispose();
  });

  it("cancels the running agent and stops showing it as busy", async () => {
    fake.reset();
    fake.setConfig({
      key: "agent",
      value: "ollama"
    });
    const backend = holdingBackend();
    const host = new WalkthroughHost(asExtensionContext(new FakeContext()), {
      registry: registryFor(backend),
      narration: fakeNarration()
    });
    const chat = attachChat(host);
    chat.receive({
      type: "ask",
      text: "q"
    });
    await vi.waitFor(() => expect(lastState(chat)["isBusy"]).toBe(true));
    chat.receive({ type: "cancel" });
    expect(backend.cancelled.count).toBe(1);
    expect(lastState(chat)["isBusy"]).toBe(false);
    host.dispose();
  });

  it("tells the user narration is off instead of doing nothing", async () => {
    const { host, chat } = startHost();
    fake.setConfig({
      key: "narration.enabled",
      value: false
    });
    chat.receive({
      type: "ask",
      text: "q"
    });
    await vi.waitFor(() => expect(lastState(chat)["stepCount"]).toBe(2));
    await host.narrateCurrentStep();
    expect(fake.recorded.info.at(-1)).toContain("Narration is turned off");
    host.dispose();
  });
});
