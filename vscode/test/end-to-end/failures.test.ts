import { describe, expect, it, vi } from "vitest";

import { lastState, startHost, startHostWith } from "@/vscode/test/end-to-end/harness.ts";
import { fakeBackend, holdingBackend } from "@/vscode/test/support.ts";
import { fake } from "@/vscode/test/vscode-mock.ts";

describe("failures and edge cases", () => {
  it("says so in the chat when the agent fails", async () => {
    const { host, chat } = startHostWith(
      fakeBackend({
        answer: "",
        failure: "boom"
      })
    );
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
    const { host, chat, backend } = startHostWith(holdingBackend());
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
