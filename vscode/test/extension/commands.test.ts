import { secretNameOf } from "@ide-code-walkthrough/shared/host/secrets";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { outputDevice } from "@/shared/src/walkthrough/model/brands.ts";
import { activated, run } from "@/vscode/test/extension/harness.ts";
import { APP_LINES, fakeNarration, holdingBackend, registryFor } from "@/vscode/test/support.ts";
import { fake, FakeDocument, FakeTextEditor, fieldOf, Position, Uri } from "@/vscode/test/vscode-mock.ts";
import { CHAT_VIEW_ID } from "@/vscode/utils/chat/names.ts";
import { ContextKey } from "@/vscode/utils/ids.ts";

beforeEach(() => {
  fake.reset();
});

describe("commands", () => {
  function selectIn({ start, end }: { start: Position; end: Position }) {
    const editor = new FakeTextEditor(new FakeDocument(Uri.file("/work/src/app.ts"), APP_LINES));
    editor.select(start, end);
    fake.activeTextEditor = editor;
  }

  /** What the chat view was asked to put in its question box. */
  async function askedInView() {
    const { webview } = fake.resolveChatView();
    await vi.waitFor(() => expect(webview.postedOfType("focusPrompt")).not.toHaveLength(0));
    expect(fake.executedCommands(`${CHAT_VIEW_ID}.focus`)).not.toHaveLength(0);
    return webview.postedOfType("focusPrompt").at(-1);
  }

  it("ask focuses the chat's question box with a question about the selected code", async () => {
    activated();
    fake.resolveChatView();
    selectIn({
      start: new Position(2, 4),
      end: new Position(5, 0)
    });
    await run("ask");
    expect(await askedInView()).toEqual({
      type: "focusPrompt",
      data: {
        text: "How does this work? (src/app.ts, lines 3-5)"
      }
    });
  });

  it("ask with nothing selected focuses an empty question box, and opens nothing else", async () => {
    activated();
    fake.resolveChatView();
    await run("ask");
    expect(await askedInView()).toEqual({
      type: "focusPrompt",
      data: {
        text: null
      }
    });
    expect(fake.recorded.inputBoxes).toEqual([]);
    expect(fake.panels).toEqual([]);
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
      "showStep",
      "toggleEditor"
    ]) {
      await expect(run(name)).resolves.toBeUndefined();
    }
    expect(fake.panels).toEqual([]);
    expect(fake.recorded.contexts.get(ContextKey.CAN_NEXT)).toBe(false);
  });

  it("openSettings opens this extension's settings", async () => {
    activated();
    await run("openSettings");
    expect(fake.executedCommands("workbench.action.openSettings")).toEqual([["@ext:Avi.code-walkthrough-vscode"]]);
  });

  it("reply to the step runs safely with no walkthrough, and asks nothing in a box of its own", async () => {
    activated();
    await run("replyToStep");
    expect(fake.recorded.inputBoxes).toEqual([]);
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

  it("chooseOutput lists the devices with the one in use marked, and saves the one picked", async () => {
    const devices = ["Speakers (Realtek)", "Headset (USB)"].flatMap(name => outputDevice(name) ?? []);
    activated({
      registry: registryFor(holdingBackend()),
      narration: fakeNarration(),
      outputDevices: () => Promise.resolve(devices)
    });
    fake.quickPickAnswers.push(items => items[2]);
    await run("chooseOutput");
    expect(fake.config.get("narration.outputDevice")).toBe("Headset (USB)");
    fake.quickPickAnswers.push(items => items[0]);
    await run("chooseOutput");
    expect(fake.config.get("narration.outputDevice")).toBe("");
    const [first, second] = fake.recorded.quickPicks.map(({ items }) =>
      items.map(item => [
        fieldOf({
          item,
          key: "label"
        }),
        fieldOf({
          item,
          key: "description"
        })
      ])
    );
    expect(first).toEqual([
      ["System default", "In use"],
      ["Speakers (Realtek)", undefined],
      ["Headset (USB)", undefined]
    ]);
    expect(second?.[2]).toEqual(["Headset (USB)", "In use"]);
  });

  it("chooseOutput says so when the devices cannot be listed", async () => {
    activated({
      registry: registryFor(holdingBackend()),
      outputDevices: () => Promise.resolve(undefined)
    });
    await run("chooseOutput");
    expect(fake.recorded.warnings).toEqual([translate("audio_output_unlisted")]);
    expect(fake.recorded.quickPicks).toEqual([]);
  });

  it("chooseVoice picks a provider, a language, then a voice, and saves the voice", async () => {
    activated({ narration: fakeNarration() });
    fake.quickPickAnswers.push(
      items => items[0],
      items =>
        items.find(
          item =>
            fieldOf({
              item,
              key: "group"
            }) === "microsoft/fr-FR"
        ),
      items => items[0]
    );
    await run("chooseVoice");
    expect(fake.config.get("narration.voice")).toBe("fr-FR-DeniseNeural");
    const [, languagePick, voicePick] = fake.recorded.quickPicks;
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
