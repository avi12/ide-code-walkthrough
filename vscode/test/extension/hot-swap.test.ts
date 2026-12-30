import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  APP_LINES,
  asExtensionContext,
  fakeBackend,
  fakeNarration,
  holdingBackend,
  registryFor,
  WALKTHROUGH_ANSWER
} from "@/vscode/test/support.ts";
import { fake, FakeContext } from "@/vscode/test/vscode-mock.ts";
import { activate } from "@/vscode/utils/extension.ts";
import type { HostOptions } from "@/vscode/utils/host/walkthrough-host.ts";
import { CHAT_VIEW_ID } from "@/vscode/utils/ids.ts";

/** The extension with its chat view open, and what the development server does to it on an edit of the host's code. */
function developed(backend: ReturnType<typeof fakeBackend>) {
  const options: HostOptions = {
    registry: registryFor(backend),
    narration: fakeNarration()
  };
  const context = new FakeContext();

  function start() {
    activate({
      context: asExtensionContext(context),
      options
    });
  }

  start();
  const view = fake.resolveChatView();
  const page = view.webview;
  page.receive({ type: "ready" });
  return {
    page,
    stop() {
      page.posted.length = 0;
      for (const subscription of context.subscriptions.splice(0).toReversed()) {
        subscription.dispose();
      }
    },
    /** The next version takes over the view, whose page stayed open. */
    startNext() {
      page.posted.length = 0;
      start();
      fake.viewProviders.get(CHAT_VIEW_ID)?.resolveWebviewView(view, {}, {});
    }
  };
}

beforeEach(() => {
  fake.reset();
  fake.setConfig({
    key: "agent",
    value: "ollama"
  });
  fake.addFile({
    path: "/work/src/app.ts",
    lines: APP_LINES
  });
});

describe("the chat's page across a hot swap of the host", () => {
  it("goes on with an answer still being written, without a moment that says nothing runs", async () => {
    const { page, stop, startNext } = developed(holdingBackend());
    page.receive({
      type: "ask",
      text: "How does it start?"
    });
    await vi.waitFor(() => expect(page.dataOfType("state").at(-1)?.["isBusy"]).toBe(true));
    const { turns, progress } = page.dataOfType("state").at(-1) ?? {};
    fake.recorded.executed.length = 0;

    stop();

    expect(page.dataOfType("state")).toEqual([]);
    expect(fake.executedCommands("setContext")).not.toContainEqual(["codeWalkthrough.busy", false]);

    startNext();

    const states = page.dataOfType("state");
    expect(states.length).toBeGreaterThan(0);
    for (const state of states) {
      expect(state).toMatchObject({
        isBusy: true,
        turns,
        progress
      });
    }
  });

  it("shows the walkthrough and the agents the last version had found, from its first word on", async () => {
    const { page, stop, startNext } = developed(fakeBackend({ answer: WALKTHROUGH_ANSWER }));
    page.receive({
      type: "ask",
      text: "How does it start?"
    });
    await vi.waitFor(() => expect(page.dataOfType("state").at(-1)?.["stepCount"]).toBe(2));
    await vi.waitFor(() => expect(page.dataOfType("state").at(-1)?.["recents"]).toHaveLength(1));
    const { turns, cursor, stepCount, padeStatus, recents, effort } = page.dataOfType("state").at(-1) ?? {};

    stop();
    startNext();

    expect(page.dataOfType("state")[0]).toMatchObject({
      turns,
      cursor,
      stepCount,
      padeStatus,
      recents,
      effort
    });
  });

  it("no longer follows the sound, which ended with the last version", () => {
    const { page, stop } = developed(holdingBackend());

    stop();

    expect(page.dataOfType("clipState")).toMatchObject([
      {
        isPlaying: false,
        isEnded: true
      }
    ]);
  });
});
