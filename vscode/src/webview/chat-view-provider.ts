import * as vscode from "vscode";
import type { ChatHostMessage, StepHostMessage, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
import { parseWebviewMessage } from "@ide-code-walkthrough/shared/protocol";
import { shellFor, webviewOptions, webviewRoot } from "./webview-shell.ts";

export const CHAT_VIEW_ID = "codeWalkthrough.chat";

/** The chat in the activity bar: serves the Svelte page, posts it state, hands its validated messages on. */
export class ChatViewProvider implements vscode.WebviewViewProvider {
  readonly #extensionUri: vscode.Uri;
  readonly #onMessage: (message: WebviewMessage) => void;
  #view: vscode.WebviewView | undefined;

  constructor(extensionUri: vscode.Uri, onMessage: (message: WebviewMessage) => void) {
    this.#extensionUri = extensionUri;
    this.#onMessage = onMessage;
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.#view = view;
    view.webview.options = webviewOptions(this.#extensionUri);
    view.webview.html = shellFor(view.webview, this.#extensionUri, "chat");
    view.webview.onDidReceiveMessage((data: unknown) => {
      const message = parseWebviewMessage(data);
      if (message !== undefined) {
        this.#onMessage(message);
      }
    });
    view.onDidDispose(() => {
      this.#view = undefined;
    });
  }

  /** Where the page may load the microphone processor from; undefined while the chat has no page. */
  workletUri(): string | undefined {
    const view = this.#view;
    return view?.webview.asWebviewUri(vscode.Uri.joinPath(webviewRoot(this.#extensionUri), "mic-worklet.js")).toString();
  }

  post(message: ChatHostMessage | StepHostMessage): void {
    void this.#view?.webview.postMessage(message);
  }

  /** Brings the chat into view; true once it has a page to talk to. */
  async reveal(): Promise<boolean> {
    await vscode.commands.executeCommand(`${CHAT_VIEW_ID}.focus`);
    return this.#view !== undefined;
  }
}
