import type { LiveSocket, SocketOpener } from "@ide-code-walkthrough/shared/voice";

const decoder = new TextDecoder();

/** The socket the Live API session runs on: Node's own WebSocket, since the host owns the key and the session. */
export function openWebSocket({ url, handlers }: Parameters<SocketOpener>[0]) {
  const socket = new WebSocket(url);
  socket.binaryType = "arraybuffer";
  socket.addEventListener("open", () => handlers.onOpen());
  socket.addEventListener("message", (event: { readonly data: unknown }) => {
    const { data } = event;
    if (typeof data === "string") {
      handlers.onMessage(data);
    } else if (data instanceof ArrayBuffer) {
      handlers.onMessage(decoder.decode(data));
    }
  });
  socket.addEventListener("close", event => handlers.onClose(event.code, event.reason));
  // The error event carries no detail, and never the url (the key rides it).
  socket.addEventListener("error", () => handlers.onError("the socket reported an error"));
  return {
    send: text => socket.send(text),
    close: () => socket.close()
  } satisfies LiveSocket;
}
