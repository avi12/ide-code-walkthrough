import * as vscode from "vscode";
import type { StepHostMessage, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
import { parseWebviewMessage } from "@ide-code-walkthrough/shared/protocol";
import { shellFor, webviewOptions } from "./webview-shell.ts";

const STEP_PANEL_TYPE = "codeWalkthrough.step";

/** The step's explanation in a panel beside the editor; it follows the cursor and closes with the walkthrough. */
export class StepPanel {
  readonly #extensionUri: vscode.Uri;
  readonly #onMessage: (message: WebviewMessage) => void;
  readonly #onClosed: (isClosedByUser: boolean) => void;
  #isClosingForUs = false;
  #panel: vscode.WebviewPanel | undefined;
  #lastStep: StepHostMessage | undefined;

  constructor(extensionUri: vscode.Uri, onMessage: (message: WebviewMessage) => void, onClosed: (isClosedByUser: boolean) => void) {
    this.#extensionUri = extensionUri;
    this.#onMessage = onMessage;
    this.#onClosed = onClosed;
  }

  get isOpen(): boolean {
    return this.#panel !== undefined;
  }

  /** Opens beside the editor without taking focus, or reuses the panel that is open. */
  show(): void {
    if (this.#panel !== undefined) {
      this.#panel.reveal(vscode.ViewColumn.Beside, true);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      STEP_PANEL_TYPE,
      "Walkthrough step",
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      { ...webviewOptions(this.#extensionUri), retainContextWhenHidden: true }
    );
    panel.webview.html = shellFor(panel.webview, this.#extensionUri, "step");
    panel.webview.onDidReceiveMessage((data: unknown) => {
      const message = parseWebviewMessage(data);
      if (message === undefined) {
        return;
      }
      if (message.type === "ready") {
        this.#resend();
      }
      this.#onMessage(message);
    });
    panel.onDidDispose(() => {
      this.#panel = undefined;
      const isClosedByUser = !this.#isClosingForUs;
      this.#isClosingForUs = false;
      this.#onClosed(isClosedByUser);
    });
    this.#panel = panel;
  }

  post(message: StepHostMessage): void {
    if (message.type === "step") {
      this.#lastStep = message;
      if (this.#panel !== undefined) {
        this.#panel.title = message.data.title;
      }
    }
    void this.#panel?.webview.postMessage(message);
  }

  close(): void {
    this.#isClosingForUs = this.#panel !== undefined;
    this.#panel?.dispose();
  }

  #resend(): void {
    if (this.#lastStep !== undefined) {
      void this.#panel?.webview.postMessage(this.#lastStep);
    }
  }
}
