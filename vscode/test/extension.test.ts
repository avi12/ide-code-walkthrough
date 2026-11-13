import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_VOICE } from "@/shared/src/walkthrough/brands.ts";
import { isRecord } from "@/shared/src/walkthrough/fenced-blocks.ts";
import { activate, deactivate } from "@/vscode/src/extension.ts";
import { chooseNarrationVoice, VOICES_UNAVAILABLE } from "@/vscode/src/host/voice-command.ts";
import type { HostOptions } from "@/vscode/src/host/walkthrough-host.ts";
import { secretNameOf } from "@/vscode/src/secrets/api-keys.ts";

import {
  APP_LINES,
  asExtensionContext,
  fakeBackend,
  fakeNarration,
  holdingBackend,
  registryFor,
  WALKTHROUGH_ANSWER
} from "./support.ts";
import { commands, fake, FakeContext, FakeDocument, FakeTextEditor, fieldOf, Position, Uri } from "./vscode-mock.ts";
import type { FakeWebview } from "./vscode-mock.ts";

interface Manifest {
  readonly contributes: {
    readonly commands: readonly { readonly command: string }[];
    readonly keybindings: readonly { readonly command: string }[];
    readonly configuration: { readonly properties: Readonly<Record<string, unknown>> };
  };
}

const manifest: Manifest = JSON.parse(readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8"));

const CHAT_VIEW = "codeWalkthrough.chat";

function stateMessages(page: FakeWebview) {
  return page.postedOfType("state").map(message => {
    const data = fieldOf({
      item: message,
      key: "data"
    });
    return isRecord(data) ? data : {};
  });
}

function activated(
  options: HostOptions = {
    registry: registryFor(holdingBackend()),
    narration: fakeNarration()
  }
) {
  const context = new FakeContext();
  activate({
    context: asExtensionContext(context),
    options
  });
  return context;
}

function run(command: string) {
  return commands.executeCommand(`codeWalkthrough.${command}`);
}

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

  it("registers the chat view provider so it keeps its page while hidden", () => {
    const registered = vi.spyOn(fake.viewProviders, "set");
    activated();
    expect(registered).toHaveBeenCalledWith(CHAT_VIEW, expect.anything());
    expect(fake.viewProviders.has(CHAT_VIEW)).toBe(true);
  });

  it("hands everything it created to the context, and deactivate releases nothing of its own", () => {
    const context = activated();
    expect(context.subscriptions.length).toBeGreaterThan(10);
    expect(deactivate()).toBeUndefined();
  });

  it("releases commands, the view and the settings listener when the context disposes", () => {
    const context = activated();
    expect(fake.configListeners).toHaveLength(1);
    for (const subscription of context.subscriptions) {
      subscription.dispose();
    }
    expect(fake.commands.size).toBe(0);
    expect(fake.viewProviders.size).toBe(0);
    expect(fake.configListeners).toHaveLength(0);
  });

  it("declares a setting for every key the code reads", () => {
    const keys = Object.keys(manifest.contributes.configuration.properties).map(key =>
      key.replace("codeWalkthrough.", "")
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
        "narration.rate"
      ])
    );
  });
});

describe("the chat page", () => {
  it("is served with a strict policy and only from the extension's own folder", () => {
    activated();
    const page = fake.resolveChatView().webview;
    expect(page.options).toMatchObject({ enableScripts: true });
    expect(JSON.stringify(page.options)).toContain("/ext/out/webview");
    expect(page.html).toContain("default-src 'none'");
    expect(page.html).toContain("/ext/out/webview/chat.js");
    expect(page.html).toContain("/ext/out/webview/chat.css");
  });

  it("answers ready with the state, and the state follows a changed setting", async () => {
    activated();
    const page = fake.resolveChatView().webview;
    page.receive({ type: "ready" });
    await vi.waitFor(() => expect(stateMessages(page).length).toBeGreaterThan(0));
    expect(stateMessages(page).at(-1)).toMatchObject({
      turns: [],
      isBusy: false,
      isMicEnabled: true,
      stepCount: 0
    });
    const before = stateMessages(page).length;
    fake.setConfig({
      key: "micMode",
      value: "off"
    });
    expect(stateMessages(page).length).toBeGreaterThan(before);
    expect(stateMessages(page).at(-1)?.["isMicEnabled"]).toBe(false);
  });

  it("ignores a settings change outside its own section", () => {
    activated();
    const page = fake.resolveChatView().webview;
    page.receive({ type: "ready" });
    const before = stateMessages(page).length;
    for (const listener of fake.configListeners) {
      listener({ affectsConfiguration: () => false });
    }
    expect(stateMessages(page)).toHaveLength(before);
  });

  it("drops invalid and unknown page messages without acting or answering", () => {
    activated();
    const page = fake.resolveChatView().webview;
    const before = page.posted.length;
    for (const bad of [
      { type: "launchMissiles" },
      { type: "ask" },
      {
        type: "goTo",
        turn: 1,
        stepIndex: -1
      },
      "ask",
      null,
      42,
      { type: "openLink" }
    ]) {
      page.receive(bad);
    }
    expect(page.posted).toHaveLength(before);
    expect(fake.externalOpened).toEqual([]);
    expect(fake.panels).toEqual([]);
  });

  it("opens web links the page asks for, and nothing else", () => {
    activated();
    const page = fake.resolveChatView().webview;
    page.receive({
      type: "openLink",
      url: "https://example.com/docs"
    });
    page.receive({
      type: "openLink",
      url: "javascript:alert(1)"
    });
    page.receive({
      type: "openLink",
      url: "file:///etc/passwd"
    });
    expect(fake.externalOpened).toEqual(["https://example.com/docs"]);
  });

  it("stores the model and the effort the page picks, per agent", async () => {
    activated();
    const page = fake.resolveChatView().webview;
    page.receive({
      type: "setModel",
      agent: "claude",
      model: "sonnet"
    });
    await vi.waitFor(() => expect(fake.config.get("models")).toEqual({ claude: "sonnet" }));
    expect(fake.config.get("agent")).toBe("claude");
    page.receive({
      type: "setModel",
      agent: "auto",
      model: ""
    });
    await vi.waitFor(() => expect(fake.config.get("agent")).toBe("auto"));
  });

  it("points the mic button at the system's dictation by default", () => {
    activated();
    const page = fake.resolveChatView().webview;
    page.receive({ type: "mic" });
    expect(page.postedOfType("focusPrompt")).toHaveLength(1);
    expect(fake.recorded.info.at(-1)).toContain("dictation");
  });
});

describe("commands", () => {
  function selectIn({ start, end }: { start: Position; end: Position }) {
    const editor = new FakeTextEditor(new FakeDocument(Uri.file("/work/src/app.ts"), APP_LINES));
    editor.select(start, end);
    fake.activeTextEditor = editor;
  }

  it("ask opens the chat and starts the prompt as a question about the selected code", async () => {
    activated();
    selectIn({
      start: new Position(2, 4),
      end: new Position(5, 0)
    });
    await run("ask");
    const page = fake.resolveChatView().webview;
    expect(page.postedOfType("focusPrompt").at(-1)).toEqual({
      type: "focusPrompt",
      data: {
        text: "How does this work? (src/app.ts, lines 3-5)"
      }
    });
  });

  it("ask with nothing selected only focuses the prompt, and still reaches a page that loads late", async () => {
    activated();
    await run("ask");
    const page = fake.resolveChatView().webview;
    expect(page.postedOfType("focusPrompt").at(-1)).toEqual({
      type: "focusPrompt",
      data: {
        text: null
      }
    });
    const before = page.postedOfType("focusPrompt").length;
    page.receive({ type: "ready" });
    expect(page.postedOfType("focusPrompt")).toHaveLength(before + 1);
    page.receive({ type: "ready" });
    expect(page.postedOfType("focusPrompt")).toHaveLength(before + 1);
  });

  it("next, previous, cancel, reset and the like run safely with no walkthrough", async () => {
    activated();
    for (const name of [
      "next",
      "previous",
      "cancel",
      "reset",
      "clearRecents",
      "refreshAgents",
      "narrate",
      "showStep"
    ]) {
      await expect(run(name)).resolves.toBeUndefined();
    }
    expect(fake.panels).toEqual([]);
    expect(fake.recorded.contexts.get("codeWalkthrough.canNext")).toBe(false);
  });

  it("openSettings opens this extension's settings", async () => {
    activated();
    await run("openSettings");
    expect(fake.executedCommands("workbench.action.openSettings")).toEqual([["@ext:Avi.code-walkthrough-vscode"]]);
  });

  it("reply asks nothing when the box is cancelled or blank", async () => {
    activated();
    fake.inputAnswers.push(undefined, "   ");
    await run("replyToStep");
    await run("replyToStep");
    expect(fake.recorded.inputBoxes).toHaveLength(2);
    expect(stateMessages(fake.resolveChatView().webview)).toEqual([]);
  });

  it("stores an API key in secret storage, never in settings, and clears it again", async () => {
    const context = activated();
    fake.quickPickAnswers.push(items =>
      items.find(
        item =>
          fieldOf({
            item,
            key: "id"
          }) === "openai-api"
      )
    );
    fake.inputAnswers.push("sk-secret");
    await run("setApiKey");
    expect(await context.secrets.get(secretNameOf("openai-api"))).toBe("sk-secret");
    expect(JSON.stringify([...fake.config])).not.toContain("sk-secret");
    expect(fake.recorded.info.at(-1)).toContain("key saved");
    fake.quickPickAnswers.push(items =>
      items.find(
        item =>
          fieldOf({
            item,
            key: "id"
          }) === "openai-api"
      )
    );
    await run("clearApiKey");
    expect(await context.secrets.get(secretNameOf("openai-api"))).toBeUndefined();
    expect(fake.recorded.info.at(-1)).toContain("key cleared");
  });

  it("keeps the key when the box is cancelled", async () => {
    const context = activated();
    fake.quickPickAnswers.push(items => items[0]);
    fake.inputAnswers.push(undefined);
    await run("setApiKey");
    expect(await context.secrets.get(secretNameOf("anthropic-api"))).toBeUndefined();
  });

  it("chooseVoice picks a language, then a voice, and saves the voice", async () => {
    activated({ narration: fakeNarration() });
    fake.quickPickAnswers.push(
      items =>
        items.find(
          item =>
            fieldOf({
              item,
              key: "locale"
            }) === "fr-FR"
        ),
      items => items[0]
    );
    await run("chooseVoice");
    expect(fake.config.get("narration.voice")).toBe("fr-FR-DeniseNeural");
    const [languagePick, voicePick] = fake.recorded.quickPicks;
    expect(
      languagePick?.items.map(item =>
        fieldOf({
          item,
          key: "label"
        })
      )
    ).toEqual(["English (United States)", "French (France)"]);
    expect(
      fieldOf({
        item: voicePick?.items[0],
        key: "label"
      })
    ).toBe("Denise · Female");
  });
});

describe("the voice picker", () => {
  function ports(voices = fakeNarration().voices()) {
    const saved: string[] = [];
    return {
      saved,
      ports: {
        voices: () => voices,
        current: () => DEFAULT_VOICE,
        save(voice: string) {
          saved.push(voice);
          return Promise.resolve();
        }
      }
    };
  }

  it("says so when the voice list cannot be had", async () => {
    const { ports: unavailable, saved } = ports(Promise.resolve([]));
    expect(await chooseNarrationVoice(unavailable)).toBeUndefined();
    expect(fake.recorded.warnings).toEqual([VOICES_UNAVAILABLE]);
    expect(saved).toEqual([]);
  });

  it("saves nothing when either list is dismissed", async () => {
    const { ports: picker, saved } = ports();
    expect(await chooseNarrationVoice(picker)).toBeUndefined();
    fake.quickPickAnswers.push(items => items[0]);
    expect(await chooseNarrationVoice(picker)).toBeUndefined();
    expect(saved).toEqual([]);
  });

  it("lists the current voice's language first, marked", async () => {
    const { ports: picker } = ports();
    await chooseNarrationVoice(picker);
    expect(
      fieldOf({
        item: fake.recorded.quickPicks[0]?.items[0],
        key: "description"
      })
    ).toBe("current");
  });
});

describe("a walkthrough through the activated extension", () => {
  it("answers a question from the palette flow into the chat", async () => {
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
    const page = fake.resolveChatView().webview;
    page.receive({
      type: "ask",
      text: "How does login work?"
    });
    await vi.waitFor(() => expect(page.postedOfType("step").length).toBeGreaterThan(0));
    await run("next");
    await vi.waitFor(() => expect(fake.recorded.contexts.get("codeWalkthrough.canPrevious")).toBe(true));
    await run("previous");
    await vi.waitFor(() => expect(fake.recorded.contexts.get("codeWalkthrough.canNext")).toBe(true));
    await run("reset");
    await vi.waitFor(() => expect(fake.recorded.contexts.get("codeWalkthrough.canNext")).toBe(false));
  });

  it("stops posting to a chat view once VS Code disposes it", () => {
    activated();
    const view = fake.resolveChatView();
    view.webview.receive({ type: "ready" });
    view.close();
    const before = view.webview.posted.length;
    fake.setConfig({
      key: "micMode",
      value: "off"
    });
    expect(view.webview.posted).toHaveLength(before);
  });
});
