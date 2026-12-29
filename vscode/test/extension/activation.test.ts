import { beforeEach, describe, expect, it, vi } from "vitest";

import { activated, run } from "@/vscode/test/extension/harness.ts";
import { manifest } from "@/vscode/test/manifest.ts";
import { APP_LINES, fakeBackend, fakeNarration, registryFor, WALKTHROUGH_ANSWER } from "@/vscode/test/support.ts";
import { fake } from "@/vscode/test/vscode-mock.ts";
import { CHAT_VIEW_ID } from "@/vscode/utils/chat/names.ts";
import { deactivate } from "@/vscode/utils/extension.ts";
import { ContextKey, EXTENSION_NAMESPACE } from "@/vscode/utils/ids.ts";

beforeEach(() => {
  fake.reset();
});

describe("activation", () => {
  it("registers every command the manifest declares, and only those", () => {
    activated();
    const declared = manifest.contributes.commands.map(entry => entry.command).sort();
    const registered = [...fake.commands.keys()].sort();
    expect(registered).toEqual(declared);
  });

  it("binds keys only to commands that exist", () => {
    const declared = new Set(manifest.contributes.commands.map(entry => entry.command));
    expect(manifest.contributes.keybindings.length).toBeGreaterThan(0);
    for (const binding of manifest.contributes.keybindings) {
      expect(declared.has(binding.command)).toBe(true);
    }
  });

  it("makes the chat its one view", () => {
    activated();
    expect([...fake.viewProviders.keys()]).toEqual([CHAT_VIEW_ID]);
    expect(fake.treeViews.size).toBe(0);
  });

  it("hands everything it created to the context, and deactivate releases nothing of its own", () => {
    const context = activated();
    expect(context.subscriptions.length).toBeGreaterThan(10);
    expect(deactivate()).toBeUndefined();
  });

  it("releases commands and the settings listener when the context disposes", () => {
    const context = activated();
    expect(fake.configListeners).toHaveLength(1);
    for (const subscription of context.subscriptions) {
      subscription.dispose();
    }
    expect(fake.commands.size).toBe(0);
    expect(fake.configListeners).toHaveLength(0);
  });

  it("declares a setting for every key the code reads", () => {
    const keys = Object.keys(manifest.contributes.configuration.properties).map(key =>
      key.replace(`${EXTENSION_NAMESPACE}.`, "")
    );
    expect(keys).toEqual(
      expect.arrayContaining([
        "agent",
        "models",
        "efforts",
        "baseUrls",
        "narration.enabled",
        "narration.autoPlay",
        "narration.voice",
        "narration.rate",
        "narration.outputDevice"
      ])
    );
  });
});

describe("a walkthrough through the activated extension", () => {
  it("answers a question sent from the chat view", async () => {
    fake.setConfig({
      key: "agent",
      value: "ollama"
    });
    fake.addFile({
      path: "/work/src/app.ts",
      lines: APP_LINES
    });
    const backend = fakeBackend({ answer: WALKTHROUGH_ANSWER });
    activated({
      registry: registryFor(backend),
      narration: fakeNarration()
    });
    fake.resolveChatView().webview.receive({
      type: "ask",
      text: "How does login work?"
    });
    // The step's thread below its lines
    await vi.waitFor(() => expect(fake.threads.length).toBeGreaterThan(0));
    await run("next");
    await vi.waitFor(() => expect(fake.recorded.contexts.get(ContextKey.CAN_PREVIOUS)).toBe(true));
    await run("previous");
    await vi.waitFor(() => expect(fake.recorded.contexts.get(ContextKey.CAN_NEXT)).toBe(true));
    await run("reset");
    await vi.waitFor(() => expect(fake.recorded.contexts.get(ContextKey.CAN_NEXT)).toBe(false));
  });
});
