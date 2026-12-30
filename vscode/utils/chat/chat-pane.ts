// The chat in the side bar: the Svelte chat page in a webview view, with its pickers in VS Code's own quick pick.
import { currentEffortLevel, modelButtonLabel } from "@ide-code-walkthrough/shared/chat";
import { webviewChatSurface } from "@ide-code-walkthrough/shared/host/webview";
import type { ChatSurface } from "@ide-code-walkthrough/shared/host/webview";
import type {
  ChatHostMessage,
  ChatView,
  FocusPromptView,
  InsertPromptView
} from "@ide-code-walkthrough/shared/protocol";
import { ChoiceScope } from "@ide-code-walkthrough/shared/protocol";
import * as vscode from "vscode";
import { showPage } from "vscode-svelte/webview";

import { pageWiring } from "@/vscode/utils/chat/page-wiring.ts";
import { setContext } from "@/vscode/utils/host/vscode-adapters.ts";
import { CHAT_PAGE, CHAT_VIEW_ID, ContextKey } from "@/vscode/utils/ids.ts";
import { askNoHost, pickEffort, pickModel } from "@/vscode/utils/native/pickers.ts";
import type { Send } from "@/vscode/utils/native/pickers.ts";

/** VS Code makes this command for every view: it opens the side bar and puts the focus in the view. */
const FOCUS_VIEW = `${CHAT_VIEW_ID}.focus`;

/** The model and effort in use, shown beside the view's title. */
function inUse({ model, effort }: ChatView) {
  return [model && modelButtonLabel(model.current), effort && currentEffortLevel(effort).label]
    .filter(Boolean)
    .join(" · ");
}

/** The chat page in the side bar, and the surface the host draws the chat on. */
export class ChatPane implements ChatSurface, vscode.WebviewViewProvider, vscode.Disposable {
  readonly #extensionUri: vscode.Uri;
  readonly #page = webviewChatSurface(message => this.#post(message));
  readonly showVoiceTyping = this.#page.showVoiceTyping;
  readonly showAnswerNarration = this.#page.showAnswerNarration;
  readonly showAnswerNarrationFailed = this.#page.showAnswerNarrationFailed;
  readonly showClip = this.#page.showClip;
  #send: Send = askNoHost;
  #registration: vscode.Disposable | undefined;
  #view: vscode.WebviewView | undefined;
  #state: ChatView | undefined;
  #isDisposed = false;

  constructor(extensionUri: vscode.Uri) {
    this.#extensionUri = extensionUri;
  }

  /** Shows the view, once there is a host to send what the user does in it. */
  connect(send: Send) {
    this.#send = send;
    this.#registration = vscode.window.registerWebviewViewProvider(CHAT_VIEW_ID, this, {
      webviewOptions: {
        retainContextWhenHidden: true
      }
    });
  }

  resolveWebviewView(view: vscode.WebviewView) {
    this.#view = view;
    view.onDidDispose(() => {
      this.#view = undefined;
    });
    showPage({
      webview: view.webview,
      extensionUri: this.#extensionUri,
      page: CHAT_PAGE,
      onDidDispose: view.onDidDispose,
      ...pageWiring(message => this.#send(message))
    });

    // A page kept through a hot swap says nothing of its own, so it is told where the chat stands
    if (this.#state) {
      this.showState(this.#state);
    }
  }

  showState(state: ChatView) {
    if (this.#isDisposed) {
      return;
    }

    this.#state = state;
    setContext({
      [ContextKey.BUSY]: state.isBusy,
      [ContextKey.HAS_WALKTHROUGH]: state.cursor !== null && state.stepCount > 0
    });

    if (this.#view) {
      this.#view.description = inUse(state);
    }

    this.#page.showState(state);
  }

  /** Opens the view with the cursor in its question box; a page still loading is asked again when it is ready. */
  async focusPrompt(prompt: FocusPromptView) {
    await vscode.commands.executeCommand(FOCUS_VIEW);
    this.#page.focusPrompt(prompt);
  }

  /** Puts what voice typing heard in the question box, with the view shown. */
  async insertPrompt(prompt: InsertPromptView) {
    await vscode.commands.executeCommand(FOCUS_VIEW);
    this.#page.insertPrompt(prompt);
  }

  get isAutoRegenerate() {
    return this.#state?.isAutoRegenerate ?? false;
  }

  pickModel() {
    return pickModel({
      model: this.#state?.model,
      send: this.#send,
      scope: ChoiceScope.CHAT
    });
  }

  pickEffort() {
    return pickEffort({
      effort: this.#state?.effort,
      send: this.#send,
      scope: ChoiceScope.CHAT
    });
  }

  dispose() {
    // A hot swap keeps the page for the next version: it stays as it is, whatever this one still says as it stops
    this.#isDisposed = true;
    this.#view = undefined;
    this.#registration?.dispose();
  }

  #post(message: ChatHostMessage) {
    void this.#view?.webview.postMessage(message);
  }
}
