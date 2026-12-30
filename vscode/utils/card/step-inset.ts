// The step's card as a page between the editor's lines, below the step's, through VS Code's proposed `editorInsets`.
// It scrolls with those lines and is not sticky: VS Code cannot move an inset, so holding it on screen rebuilds it.
import { webviewStepSurface } from "@ide-code-walkthrough/shared/host/webview";
import type { StepSurface } from "@ide-code-walkthrough/shared/host/webview";
import { STEP_CLIP, stepKeySchema, WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
import type {
  ClipStateView,
  NarrationView,
  StepHostMessage,
  StepView,
  WebviewMessage
} from "@ide-code-walkthrough/shared/protocol";
import * as vscode from "vscode";
import { swapMemory } from "vscode-svelte/entrypoints";
import { InsetPlacement, showPageInset } from "vscode-svelte/inset";
import type { ShownInset } from "vscode-svelte/inset";
import { z } from "zod";

import { FIRST_INSET_LINES, insetLines } from "@/vscode/utils/card/inset-lines.ts";
import { pageWiring } from "@/vscode/utils/chat/page-wiring.ts";
import { STEP_PAGE } from "@/vscode/utils/ids.ts";
import { askNoHost } from "@/vscode/utils/native/pickers.ts";
import type { Send } from "@/vscode/utils/native/pickers.ts";
import type { StepPlace } from "@/vscode/utils/native/step-thread.ts";

/** The height the card of a step asked for, once its page has measured itself. */
const fittedSchema = z.object({
  key: stepKeySchema,
  lines: z.number()
});

/**
 * Where that height waits while a hot swap replaces the code: the inset on screen is only given to a version that asks
 * for one as high, and another would load the page anew.
 */
const fittedSwap = swapMemory("codeWalkthrough.cardHeight");

interface StepInsetOptions {
  readonly extensionUri: vscode.Uri;
  /** Runs after each try that put the inset up. */
  onShown(): void;
  /** Runs after each try that VS Code refused. */
  onRefused(): void;
}

/** The step's card as a webview inset below the lines of the step. */
export class StepInset implements StepSurface, vscode.Disposable {
  readonly #options: StepInsetOptions;
  readonly #page = webviewStepSurface(message => this.#post(message));
  readonly showNarrationFailed = this.#page.showNarrationFailed;
  readonly focusReply = this.#page.focusReply;
  #isDisposed = false;
  #send: Send = askNoHost;
  #inset: ShownInset | undefined;
  /** The inset whose page has asked for the step; its asking again means the framework made the page anew. */
  #loadedInset: ShownInset | undefined;
  /** The step that page loaded with. */
  #loadedKey: StepView["key"] | undefined;
  /** The height last asked of the inset. */
  #askedHeight: number = FIRST_INSET_LINES;
  /** What the inset on screen was put up for: the step and its lines. */
  #shownFor: string | undefined;
  #step: StepView | undefined;
  #place: StepPlace | undefined;
  #watcher: vscode.Disposable | undefined;
  #fitted = fittedSchema.safeParse(fittedSwap.take()).data;
  /** What a page made anew for another height is told, so that the narration goes on. */
  #narration: NarrationView | undefined;
  #clip: ClipStateView | undefined;
  #isNarrationOwed = false;
  /** The page has its narration, and asked to play it after the version that had the sound was swapped out. */
  #isSoundOwed = false;

  constructor(options: StepInsetOptions) {
    this.#options = options;
  }

  connect(send: Send) {
    this.#send = send;
    // VS Code drops an inset when its editor shows another file: it comes back with the step's file
    this.#watcher = vscode.window.onDidChangeVisibleTextEditors(() => this.#open());
  }

  showStep(view: StepView) {
    if (view.key !== this.#step?.key) {
      this.#narration = undefined;
      this.#clip = undefined;
      this.#isNarrationOwed = false;
      this.#isSoundOwed = false;
    }

    this.#step = view;
    this.#tellStep(view);
    this.#open();
  }

  showNarration(view: NarrationView) {
    this.#narration = view;
    this.#clip = undefined;

    if (this.#isSoundOwed) {
      this.#isSoundOwed = false;
      this.#send({
        type: WalkthroughMessage.CLIP_PLAY,
        clip: STEP_CLIP
      });
      return;
    }

    this.#page.showNarration(view);
  }

  showClip(view: ClipStateView) {
    if (view.clip === STEP_CLIP) {
      this.#clip = view;
    }

    this.#page.showClip(view);
  }

  /** Where the current step's lines are; `undefined` while they are being opened. */
  place(place: StepPlace | undefined) {
    // A move loads a new page, which carries on with the narration
    const isMoved = this.#inset !== undefined && place?.range.end.line !== this.#place?.range.end.line;
    this.#isNarrationOwed ||= isMoved && this.#narration !== undefined;
    this.#place = place;
    this.#open();
  }

  close() {
    this.#place = undefined;
    this.#drop();
  }

  dispose() {
    // A step still being opened when a hot swap ends this version must not put a card up
    this.#isDisposed = true;
    fittedSwap.keep(this.#fitted);
    this.#watcher?.dispose();
    this.close();
  }

  /** A page made anew, for another height or place, must not start reading the step from the top again. */
  #tellStep(view: StepView) {
    const isLoadedWith = this.#isPageLoaded() && this.#loadedKey === view.key;
    const isMadeAnew = this.#fitted?.key === view.key || this.#narration !== undefined || isLoadedWith;
    this.#page.showStep(
      isMadeAnew
        ? {
            ...view,
            isAutoPlay: false
          }
        : view
    );
  }

  #receive(message: WebviewMessage) {
    if (message.type === WalkthroughMessage.CARD_HEIGHT) {
      this.#fit(message.pixels);
      return;
    }

    const isSoundGone = message.type === WalkthroughMessage.CLIP_PLAY && this.#narration === undefined;
    if (isSoundGone) {
      this.#isSoundOwed = true;
      this.#send({ type: WalkthroughMessage.NARRATE });
      return;
    }

    if (message.type === WalkthroughMessage.CLIP_STOP) {
      // The page let go of its narration, so none is owed to the one after it
      this.#narration = undefined;
      this.#clip = undefined;
    }

    if (message.type !== WalkthroughMessage.READY) {
      this.#send(message);
      return;
    }

    // The framework moves an inset by making its page anew, without a word to the extension
    this.#isNarrationOwed ||= this.#isPageLoaded() && this.#narration !== undefined;
    // The host answers with the step before the narration follows it
    this.#send(message);
    this.#loadedInset = this.#inset;
    this.#loadedKey = this.#step?.key;
    this.#resumeNarration();
  }

  #isPageLoaded() {
    return this.#inset !== undefined && this.#loadedInset === this.#inset;
  }

  /** Hands a page made anew the narration its predecessor was reading, or was about to. */
  #resumeNarration() {
    const isOwed = this.#isNarrationOwed;
    this.#isNarrationOwed = false;

    const isReading = this.#clip === undefined || this.#clip.isPlaying;
    if (isOwed && isReading && this.#narration !== undefined) {
      this.#page.showNarration(this.#narration);
    }
  }

  /**
   * Resizes the inset when the card needs another number of lines. While a step is being read it only grows: a page
   * made anew gets the subtitles after its first measure, so shrinking to that measure would go on forever.
   */
  #fit(pixels: number) {
    const step = this.#step;
    const place = this.#place;
    const inset = this.#inset;
    if (step === undefined || place === undefined || inset === undefined) {
      return;
    }

    const lines = insetLines({
      pixels,
      uri: place.uri
    });
    const isReadingAloud = this.#narration !== undefined;
    const asked = this.#askedHeight;
    const isEnough = lines === asked || (isReadingAloud && lines < asked);
    this.#fitted = {
      key: step.key,
      lines: isEnough ? asked : lines
    };

    if (isEnough) {
      return;
    }

    this.#isNarrationOwed = true;
    this.#askedHeight = lines;
    void inset.update({
      height: lines
    });
  }

  #drop() {
    const inset = this.#inset;
    this.#inset = undefined;
    this.#shownFor = undefined;
    inset?.dispose();
  }

  #open() {
    const step = this.#step;
    const place = this.#place;
    if (this.#isDisposed || step === undefined || place === undefined) {
      return;
    }

    const uri = place.uri.toString();
    const wanted = JSON.stringify([step.key, uri, place.range.end.line]);
    const isShown = this.#inset !== undefined && this.#shownFor === wanted;
    if (isShown) {
      return;
    }

    const editor = vscode.window.visibleTextEditors.find(shown => shown.document.uri.toString() === uri);
    if (editor === undefined) {
      return;
    }

    const shown = this.#inset;
    if (shown?.editor === editor) {
      this.#shownFor = wanted;
      void shown.update({
        lines: place.range
      });
      return;
    }

    this.#drop();
    const height = this.#fitted?.key === step.key ? this.#fitted.lines : FIRST_INSET_LINES;
    const inset = showPageInset({
      editor,
      lines: place.range,
      placement: InsetPlacement.BELOW,
      height,
      extensionUri: this.#options.extensionUri,
      page: STEP_PAGE,
      ...pageWiring(message => this.#receive(message))
    });
    if (inset === undefined) {
      this.#options.onRefused();
      return;
    }

    this.#inset = inset;
    this.#askedHeight = height;
    this.#shownFor = wanted;
    this.#options.onShown();
    inset.onDidDispose(() => {
      if (this.#inset === inset) {
        this.#inset = undefined;
        this.#shownFor = undefined;
      }
    });
    // A page kept through a hot swap says nothing of its own, so it is told the step; a new one asks when it loads
    this.#tellStep(step);
  }

  #post(message: StepHostMessage) {
    void this.#inset?.webview.postMessage(message);
  }
}
