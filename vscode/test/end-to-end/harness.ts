import type { AgentBackend } from "@ide-code-walkthrough/shared";
import { expect, vi } from "vitest";

import { isRecord } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import {
  APP_LINES,
  asExtensionContext,
  attachChat,
  fakeAudio,
  fakeBackend,
  fakeNarration,
  registryFor,
  WALKTHROUGH_ANSWER
} from "@/vscode/test/support.ts";
import type { FakeBackend } from "@/vscode/test/support.ts";
import { fake, FakeContext, fieldOf } from "@/vscode/test/vscode-mock.ts";
import type { FakeTextEditor, FakeWebview } from "@/vscode/test/vscode-mock.ts";
import { createWalkthroughHost } from "@/vscode/utils/host/walkthrough-host.ts";
import type { WalkthroughHost } from "@/vscode/utils/host/walkthrough-host.ts";

export interface Harness {
  readonly host: WalkthroughHost;
  readonly chat: FakeWebview;
  readonly backend: FakeBackend;
  readonly narration: ReturnType<typeof fakeNarration>;
  readonly audio: ReturnType<typeof fakeAudio>;
}

/** A host whose agent is `backend`, over a project with the one file the walkthrough is about. */
export function startHostWith<Backend extends AgentBackend>(backend: Backend) {
  fake.reset();
  fake.setConfig({
    key: "agent",
    value: "ollama"
  });
  fake.addFile({
    path: "/work/src/app.ts",
    lines: APP_LINES
  });
  const narration = fakeNarration();
  const audio = fakeAudio();
  const host = createWalkthroughHost({
    context: asExtensionContext(new FakeContext()),
    options: {
      registry: registryFor(backend),
      narration,
      audio: audio.audio
    }
  });
  currentChat = attachChat();
  return {
    host,
    chat: currentChat,
    backend,
    narration,
    audio
  };
}

export function startHost() {
  return startHostWith(fakeBackend({ answer: WALKTHROUGH_ANSWER })) satisfies Harness;
}

export function lastState(chat: FakeWebview) {
  const last = chat.postedOfType("state").at(-1);
  if (!isRecord(last)) {
    throw new Error("The chat got no state");
  }

  const { data } = last;
  if (!isRecord(data)) {
    throw new Error("The state has no data");
  }

  return data;
}

/** The step messages are recorded with the chat's; this is the chat of the host `startHost` made last. */
let currentChat: FakeWebview | undefined;
export function stepPanel() {
  if (currentChat === undefined) {
    throw new Error("No chat was attached");
  }

  return { webview: currentChat };
}

export function stepViews() {
  return stepPanel()
    .webview.postedOfType("step")
    .map(message => {
      const data: unknown = fieldOf({
        item: message,
        key: "data"
      });
      return isRecord(data) ? data : {};
    });
}

/** The editor the latest step opened in. */
export function editor() {
  const latest = fake.editors.at(-1);
  if (latest === undefined) {
    throw new Error("No editor was opened");
  }

  return latest;
}

function isStepDecoration(options: Readonly<Record<string, unknown>>) {
  return options["border"] === undefined;
}

export function stepRanges(target: FakeTextEditor) {
  return target.decorationCalls
    .filter(call => isStepDecoration(call.options))
    .map(call => call.ranges.map(range => [range.start.line, range.end.line]));
}

export function focusRanges(target: FakeTextEditor) {
  return target.decorationCalls
    .filter(call => !isStepDecoration(call.options))
    .map(call => call.ranges.map(range => [range.start.line, range.end.line]));
}

/** A host that has answered a question with the two-step walkthrough. */
export async function startAnsweredHost() {
  const harness = startHost();
  harness.chat.receive({ type: "ready" });
  harness.chat.receive({
    type: "ask",
    text: "How does login work?"
  });
  await vi.waitFor(() => expect(lastState(harness.chat)["stepCount"]).toBe(2));
  return harness;
}
