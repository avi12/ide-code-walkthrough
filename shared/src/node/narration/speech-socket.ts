import { openNodeWebSocket } from "@/shared/src/node/web-socket.ts";

import type { ChunkAttempt } from "./voice-client.ts";
import { failedAttempt } from "./voice-client.ts";

export interface SocketHandlers {
  onOpen(): void;
  onText(data: string): void;
  onBinary(data: Uint8Array): void;
  onError(): void;
  onClose(code: number): void;
}

export interface SpeechSocket {
  send(text: string): void;
  close(): void;
}

/** The seam tests fake: opens a socket to `url` and reports into `handlers`. */
export type OpenSocket = (connection: {
  url: string;
  headers: Record<string, string>;
  handlers: SocketHandlers;
}) => SpeechSocket;

export const NORMAL_CLOSE_CODE = 1000;

/** Node's global (undici) WebSocket, which alone takes the headers the services insist on. */
export function openSpeechSocket({ url, headers, handlers }: Parameters<OpenSocket>[0]) {
  const socket = openNodeWebSocket({
    url,
    headers
  });
  socket.binaryType = "arraybuffer";
  socket.onopen = () => handlers.onOpen();
  socket.onmessage = event => {
    const data: unknown = event.data;
    if (typeof data === "string") {
      handlers.onText(data);
    } else if (data instanceof ArrayBuffer) {
      handlers.onBinary(new Uint8Array(data));
    }
  };
  socket.onerror = () => handlers.onError();
  socket.onclose = event => handlers.onClose(event.code);
  return {
    send: text => socket.send(text),
    close: () => socket.close(NORMAL_CLOSE_CODE)
  } satisfies SpeechSocket;
}

/** What one service says and hears over its socket. */
interface Conversation extends Pick<SocketHandlers, "onText" | "onBinary" | "onClose"> {
  /** The messages that ask for the speech, sent once the socket is open. */
  requests(): readonly string[];
}

/** Holds one request's conversation on a socket of its own; resolves with undefined once all is said, or with how it failed. */
export function converse({
  url,
  headers,
  openSocket = openSpeechSocket,
  signal,
  silenceMs,
  isSilenceWatchedThroughout,
  silent,
  unreachable,
  cancelled,
  createConversation
}: {
  url: string;
  headers: Record<string, string>;
  openSocket?: OpenSocket | undefined;
  signal?: AbortSignal | undefined;
  /** A service that says nothing for this long is given up on. */
  silenceMs: number;
  /** Whether it is also given up on for falling silent after its first answer. */
  isSilenceWatchedThroughout: boolean;
  silent: ChunkAttempt;
  /** Why it failed when the connection is refused, and when `signal` aborts. */
  unreachable: string;
  cancelled: string;
  /** `end` closes the socket: without a failure, all was said. */
  createConversation: (end: (failure?: ChunkAttempt) => void) => Conversation;
}) {
  return new Promise<ChunkAttempt | undefined>(resolve => {
    let silence: ReturnType<typeof setTimeout> | undefined;
    let isEnded = false;

    function end(failure?: ChunkAttempt) {
      if (isEnded) {
        return;
      }

      isEnded = true;
      clearTimeout(silence);
      signal?.removeEventListener("abort", onAbort);
      socket.close();
      resolve(failure);
    }

    function onAbort() {
      end(failedAttempt({ reason: cancelled }));
    }

    function awaitAnswer() {
      clearTimeout(silence);
      silence = setTimeout(() => end(silent), silenceMs);
    }

    function heard() {
      if (isSilenceWatchedThroughout) {
        awaitAnswer();
      } else {
        clearTimeout(silence);
      }
    }

    if (signal?.aborted === true) {
      resolve(failedAttempt({ reason: cancelled }));
      return;
    }

    const conversation = createConversation(end);
    const socket = openSocket({
      url,
      headers,
      handlers: {
        onOpen() {
          awaitAnswer();

          for (const request of conversation.requests()) {
            socket.send(request);
          }
        },
        onText(data) {
          heard();
          conversation.onText(data);
        },
        onBinary(data) {
          heard();
          conversation.onBinary(data);
        },
        onError() {
          end(
            failedAttempt({
              reason: unreachable,
              isDropped: true
            })
          );
        },
        onClose: code => conversation.onClose(code)
      }
    });
    // Only now: when the socket cannot be made, no timer or listener is left behind to end it
    signal?.addEventListener("abort", onAbort);
    awaitAnswer();
  });
}
