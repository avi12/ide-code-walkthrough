import { draftKeyOf } from "@ide-code-walkthrough/shared/protocol";
import { STEP_CLIP, stepKeySchema, WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
import type { NarrationView, StepView } from "@ide-code-walkthrough/shared/protocol";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as vscode from "vscode";

import { window } from "@/vscode/test/vscode-mock.ts";
import { StepInset } from "@/vscode/utils/card/step-inset.ts";

const page = vi.hoisted(() => ({
  posted: new Array<unknown>(),
  opened: 0,
  updates: new Array<unknown>(),
  say(_data: object) {}
}));

vi.mock("vscode-svelte/inset", () => ({
  InsetPlacement: {
    BELOW: "below"
  },
  showPageInset({ editor, onMessage }: { editor: object; onMessage: (data: object) => void }) {
    page.say = onMessage;
    page.opened += 1;
    return {
      editor,
      // Less than asked for, as when the code needs the room
      height: 5,
      async update(change: unknown) {
        page.updates.push(change);
      },
      webview: {
        postMessage: (message: unknown) => page.posted.push(message)
      },
      onDidDispose() {},
      dispose() {}
    };
  }
}));

const FILE = vscode.Uri.file("/project/app.ts");
const STEP: StepView = {
  key: stepKeySchema.parse("turn:0"),
  draft: draftKeyOf({
    chatId: undefined,
    key: stepKeySchema.parse("turn:0"),
    reliesOn: undefined
  }),
  title: "Start",
  explanation: "Where it starts",
  mermaid: null,
  location: "app.ts:1",
  area: null,
  index: 0,
  count: 1,
  isNarrationEnabled: true,
  isAutoPlay: true,
  thread: [],
  progress: null,
  model: null,
  effort: null,
  canRequestChange: false
};
const NARRATION: NarrationView = {
  key: STEP.key,
  mimeType: "audio/mpeg",
  audio: "",
  spans: [],
  starts: []
};

const NEXT_STEP: StepView = {
  ...STEP,
  key: stepKeySchema.parse("turn:1")
};
const LINE_PIXELS = 20;
const TALL_CARD_LINES = 30;

/** The inset of a card on screen, whose page has loaded once and is being read the step. */
function readingCard() {
  Object.assign(window, {
    visibleTextEditors: [
      {
        document: {
          uri: FILE
        }
      }
    ]
  });
  const card = new StepInset({
    extensionUri: vscode.Uri.file("/extension"),
    onShown() {},
    onRefused() {}
  });
  card.connect(message => {
    if (message.type === WalkthroughMessage.READY) {
      card.showStep(STEP);
    }
  });
  card.showStep(STEP);
  card.place({
    uri: FILE,
    range: new vscode.Range(0, 0, 2, 0)
  });
  page.say({ type: WalkthroughMessage.READY });
  card.showNarration(NARRATION);
  return card;
}

describe("the step card", () => {
  beforeEach(async () => {
    await vscode.workspace.getConfiguration("editor").update("lineHeight", LINE_PIXELS);
    page.posted.length = 0;
    page.updates.length = 0;
    page.opened = 0;
  });

  it("resizes the inset in place, once for each height the card asks for", () => {
    readingCard();

    page.say({
      type: WalkthroughMessage.CARD_HEIGHT,
      pixels: TALL_CARD_LINES * LINE_PIXELS
    });
    page.say({
      type: WalkthroughMessage.CARD_HEIGHT,
      pixels: TALL_CARD_LINES * LINE_PIXELS
    });

    expect(page.updates).toEqual([
      {
        height: TALL_CARD_LINES
      }
    ]);
    expect(page.opened).toBe(1);
  });

  it("moves the inset to other lines of the same editor, and reads on in the new page", () => {
    const card = readingCard();
    const range = new vscode.Range(4, 0, 6, 0);

    card.place({
      uri: FILE,
      range
    });
    page.posted.length = 0;
    page.say({ type: WalkthroughMessage.READY });

    expect(page.updates).toEqual([
      {
        lines: range
      }
    ]);
    expect(page.opened).toBe(1);
    expect(page.posted).toContainEqual({
      type: WalkthroughMessage.NARRATION,
      data: NARRATION
    });
  });

  it("reads a new step aloud in the inset it moves", () => {
    const card = readingCard();
    page.posted.length = 0;

    card.showStep(NEXT_STEP);

    expect(page.posted).toEqual([
      {
        type: WalkthroughMessage.STEP,
        data: NEXT_STEP
      }
    ]);
    expect(page.opened).toBe(1);
  });

  it("gives a page the framework made anew the step and its narration, without starting over", () => {
    readingCard();
    page.posted.length = 0;

    page.say({ type: WalkthroughMessage.READY });

    expect(page.posted).toEqual([
      {
        type: WalkthroughMessage.STEP,
        data: {
          ...STEP,
          isAutoPlay: false
        }
      },
      {
        type: WalkthroughMessage.NARRATION,
        data: NARRATION
      }
    ]);
  });

  it("does not start a paused narration again in a page made anew", () => {
    const card = readingCard();
    card.showClip({
      clip: STEP_CLIP,
      isPlaying: false,
      isEnded: false,
      positionMs: 500
    });
    page.posted.length = 0;

    page.say({ type: WalkthroughMessage.READY });

    expect(page.posted).toEqual([
      {
        type: WalkthroughMessage.STEP,
        data: {
          ...STEP,
          isAutoPlay: false
        }
      }
    ]);
  });
});
