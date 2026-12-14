import { isRecord } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import type { Uri } from "@/vscode/test/mock/types/uri.ts";
import type { Disposable } from "@/vscode/test/mock/types/values.ts";

type MessageHandler = (data: unknown) => void;

export class FakeWebview {
  options: unknown;
  html = "";
  readonly cspSource = "fake-csp";
  readonly posted: unknown[] = [];
  #handler: MessageHandler | undefined;

  asWebviewUri(uri: Uri) {
    return uri;
  }

  postMessage(message: unknown) {
    this.posted.push(message);
    return Promise.resolve(true);
  }

  onDidReceiveMessage(handler: MessageHandler) {
    this.#handler = handler;
    return { dispose: () => undefined } satisfies Disposable;
  }

  /** What the page would send with `postMessage`. */
  receive(data: unknown) {
    this.#handler?.(data);
  }

  postedOfType(type: string) {
    return this.posted.filter(
      message =>
        fieldOf({
          item: message,
          key: "type"
        }) === type
    );
  }
}

export class FakeWebviewView {
  readonly webview = new FakeWebview();
  #onDispose: (() => void) | undefined;

  /** An arrow, as VS Code's events can be passed around on their own. */
  readonly onDidDispose = (handler: () => void) => {
    this.#onDispose = handler;
    return { dispose: () => undefined } satisfies Disposable;
  };

  close() {
    this.#onDispose?.();
  }
}

export class FakeWebviewPanel {
  readonly webview = new FakeWebview();
  readonly viewType: string;
  title: string;
  readonly revealed: {
    column: number | undefined;
    preserveFocus: boolean | undefined;
  }[] = [];
  #onDispose: (() => void) | undefined;

  constructor(viewType: string, title: string) {
    this.viewType = viewType;
    this.title = title;
  }

  reveal(column?: number, preserveFocus?: boolean) {
    this.revealed.push({
      column,
      preserveFocus
    });
  }

  onDidDispose(handler: () => void) {
    this.#onDispose = handler;
    return { dispose: () => undefined } satisfies Disposable;
  }

  dispose() {
    this.#onDispose?.();
  }
}

export function fieldOf({ item, key }: { item: unknown; key: string }) {
  return isRecord(item) ? item[key] : undefined;
}
