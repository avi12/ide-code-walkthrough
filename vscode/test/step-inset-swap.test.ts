import { STEP_CLIP, WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
import type { NarrationView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as vscode from "vscode";

import { window } from "@/vscode/test/vscode-mock.ts";
import { FIRST_INSET_LINES } from "@/vscode/utils/card/inset-lines.ts";
import { StepInset } from "@/vscode/utils/card/step-inset.ts";
import { stepMessage } from "@/vscode/webview/harness/fixtures.ts";

const page = vi.hoisted(() => ({
  posted: new Array<unknown>(),
  heights: new Array<number>(),
  say(_data: object) {}
}));

vi.mock("vscode-svelte/inset", () => ({
  InsetPlacement: {
    BELOW: "below"
  },
  showPageInset({ editor, height, onMessage }: { editor: object; height: number; onMessage: (data: object) => void }) {
    page.say = onMessage;
    page.heights.push(height);
    return {
      editor,
      async update() {},
      webview: {
        postMessage: (message: unknown) => page.posted.push(message)
      },
      onDidDispose() {},
      dispose() {}
    };
  }
}));

const FILE = vscode.Uri.file("/project/app.ts");
const LINE_PIXELS = 20;
const TALL_CARD_LINES = 30;
const PLAY = {
  type: WalkthroughMessage.CLIP_PLAY,
  clip: STEP_CLIP
} satisfies WebviewMessage;

function shownStep() {
  if (stepMessage.type !== WalkthroughMessage.STEP) {
    throw new Error("The fixture is no step");
  }

  return stepMessage.data;
}

/** The card one version of the code shows, with what it asks of its host. */
function shownCard() {
  const asked: WebviewMessage[] = [];
  const card = new StepInset({
    extensionUri: vscode.Uri.file("/extension"),
    onShown() {},
    onRefused() {}
  });
  card.connect(message => asked.push(message));
  card.showStep(shownStep());
  card.place({
    uri: FILE,
    range: new vscode.Range(0, 0, 2, 0)
  });
  return {
    asked,
    card
  };
}

describe("the step card across a hot swap", () => {
  beforeEach(async () => {
    await vscode.workspace.getConfiguration("editor").update("lineHeight", LINE_PIXELS);
    page.posted.length = 0;
    page.heights.length = 0;
    Object.assign(window, {
      visibleTextEditors: [
        {
          document: {
            uri: FILE
          }
        }
      ]
    });
  });

  it("asks for the inset on screen, which is as high as its card needed", () => {
    const { card } = shownCard();
    page.say({
      type: WalkthroughMessage.CARD_HEIGHT,
      pixels: TALL_CARD_LINES * LINE_PIXELS
    });
    card.dispose();

    shownCard().card.dispose();

    expect(page.heights).toEqual([FIRST_INSET_LINES, TALL_CARD_LINES]);
  });

  it("has the step read again for a page that kept its narration, and plays it there", () => {
    const { asked, card } = shownCard();
    const narration: NarrationView = {
      key: shownStep().key,
      mimeType: "audio/mpeg",
      audio: "",
      spans: [],
      starts: []
    };

    page.say(PLAY);

    expect(asked).toEqual([{ type: WalkthroughMessage.NARRATE }]);
    page.posted.length = 0;
    card.showNarration(narration);
    expect(asked.at(-1)).toEqual(PLAY);
    expect(page.posted).toEqual([]);

    // From then on the sound is there
    page.say(PLAY);
    expect(asked.slice(1)).toEqual([PLAY, PLAY]);
    card.dispose();
  });

  it("owes no narration to a card made anew after the last one let go of it", () => {
    const { card } = shownCard();
    page.say({ type: WalkthroughMessage.READY });
    card.showNarration({
      key: shownStep().key,
      mimeType: "audio/mpeg",
      audio: "",
      spans: [],
      starts: []
    });
    page.say({
      type: WalkthroughMessage.CLIP_STOP,
      clip: STEP_CLIP
    });
    page.posted.length = 0;

    page.say({ type: WalkthroughMessage.READY });

    expect(page.posted).toEqual([]);
    card.dispose();
  });
});
