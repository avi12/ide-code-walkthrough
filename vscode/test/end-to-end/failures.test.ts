import { describe, expect, it, vi } from "vitest";

import { lastState, startHost } from "@/vscode/test/end-to-end/harness.ts";
import {
  asExtensionContext,
  attachChat,
  fakeBackend,
  fakeNarration,
  holdingBackend,
  registryFor
} from "@/vscode/test/support.ts";
import { fake, FakeContext } from "@/vscode/test/vscode-mock.ts";
import { createWalkthroughHost } from "@/vscode/utils/host/walkthrough-host.ts";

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
    const host = createWalkthroughHost({
      context: asExtensionContext(new FakeContext()),
      options: {
        registry: registryFor(failing),
        narration: fakeNarration()
      }
    });
    const chat = attachChat();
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
    const host = createWalkthroughHost({
      context: asExtensionContext(new FakeContext()),
      options: {
        registry: registryFor(backend),
        narration: fakeNarration()
      }
    });
    const chat = attachChat();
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
