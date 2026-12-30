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
    return this.posted.filter(isRecord).filter(message => message["type"] === type);
  }

  /** What each message of the type carried. */
  dataOfType(type: string) {
    return this.postedOfType(type)
      .map(message => message["data"])
      .filter(isRecord);
  }
}

export class FakeWebviewView {
  readonly webview = new FakeWebview();
  /** An arrow, as VS Code's events can be passed around on their own. */
  readonly onDidDispose = () => ({ dispose: () => undefined }) satisfies Disposable;
}
