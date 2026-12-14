// The step's card, wherever VS Code can draw it: a page between the editor's lines when the proposed inset API is
// enabled for this extension, else the editor's own comment thread. Never both.
import type { StepSurface } from "@ide-code-walkthrough/shared/host/webview";
import type {
  ClipStateView,
  NarrationFailedView,
  NarrationView,
  StepView
} from "@ide-code-walkthrough/shared/protocol";
import * as vscode from "vscode";

import { StepInset } from "@/vscode/utils/card/step-inset.ts";
import { askNoHost } from "@/vscode/utils/native/pickers.ts";
import type { Send } from "@/vscode/utils/native/pickers.ts";
import { StepThread } from "@/vscode/utils/native/step-thread.ts";
import type { StepPlace } from "@/vscode/utils/native/step-thread.ts";

/** The proposed function is there in every recent VS Code, and throws unless the extension may use it. */
function hasInsetApi() {
  return "createWebviewTextEditorInset" in vscode.window;
}

/** The step's card, as an inset or else a comment thread, whichever VS Code accepts. */
export class StepCard implements StepSurface, vscode.Disposable {
  readonly #inset: StepInset | undefined;
  /**
   * Made only once an inset is refused: a comment thread kept through a hot swap goes when the new code makes no
   * comment controller for it.
   */
  #thread: StepThread | undefined;
  #send: Send = askNoHost;
  #step: StepView | undefined;
  #place: StepPlace | undefined;

  constructor(extensionUri: vscode.Uri) {
    if (hasInsetApi()) {
      this.#inset = new StepInset({
        extensionUri,
        onShown: () => this.#dropThread(),
        onRefused: () => this.#useThread()
      });
    }
  }

  /** Where the card sends what the user does, once the host that takes it is built. */
  connect(send: Send) {
    this.#send = send;
    this.#thread?.connect(send);
    this.#inset?.connect(send);

    if (this.#inset === undefined) {
      this.#useThread();
    }
  }

  showStep(view: StepView) {
    this.#step = view;
    this.#thread?.showStep(view);
    this.#inset?.showStep(view);
  }

  showNarration(view: NarrationView) {
    this.#thread?.showNarration(view);
    this.#inset?.showNarration(view);
  }

  showNarrationFailed(view: NarrationFailedView) {
    this.#thread?.showNarrationFailed(view);
    this.#inset?.showNarrationFailed(view);
  }

  showClip(view: ClipStateView) {
    this.#thread?.showClip(view);
    this.#inset?.showClip(view);
  }

  focusReply() {
    this.#thread?.focusReply();
    this.#inset?.focusReply();
  }

  place(place: StepPlace | undefined) {
    this.#place = place;
    this.#thread?.place(place);
    this.#inset?.place(place);
  }

  close() {
    this.#place = undefined;
    this.#thread?.close();
    this.#inset?.close();
  }

  dispose() {
    this.#inset?.dispose();
    this.#dropThread();
  }

  #dropThread() {
    this.#thread?.dispose();
    this.#thread = undefined;
  }

  /** The comment card takes over, with the step and the place the inset was given. */
  #useThread() {
    if (this.#thread !== undefined) {
      return;
    }

    const thread = new StepThread();
    this.#thread = thread;
    thread.connect(this.#send);

    if (this.#step !== undefined) {
      thread.showStep(this.#step);
    }

    thread.place(this.#place);
  }
}
