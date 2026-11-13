// The typed pair both sides use. Neither needs the DOM or the vscode types: a poster and an event target are enough.
import type { HostMessage, WebviewMessage } from "./messages.ts";

/** `acquireVsCodeApi()` in a webview, `webview` in the host: anything that can post a message. */
export interface MessagePoster<Message> {
  postMessage(message: Message): unknown;
}

export interface MessageEventSource {
  addEventListener(type: "message", listener: (event: { readonly data: unknown }) => void): void;
  removeEventListener(type: "message", listener: (event: { readonly data: unknown }) => void): void;
}

export function postMessage<Message extends HostMessage | WebviewMessage>({
  poster,
  message
}: {
  poster: MessagePoster<Message>;
  message: Message;
}) {
  poster.postMessage(message);
}

/** Listens for messages that `parse` accepts (it drops the rest) and returns the function that stops listening. */
export function onMessage<Message extends HostMessage | WebviewMessage>({
  source,
  parse,
  handler
}: {
  source: MessageEventSource;
  parse: (data: unknown) => Message | undefined;
  handler: (message: Message) => void;
}) {
  function listener(event: { readonly data: unknown }) {
    const message = parse(event.data);
    if (message) {
      handler(message);
    }
  }
  source.addEventListener("message", listener);
  return () => source.removeEventListener("message", listener);
}
