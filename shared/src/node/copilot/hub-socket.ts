import type { AccessToken } from "./access.ts";
import type { HubOutcome } from "./hub-protocol.ts";
import {
  chatCall,
  chatUrl,
  HANDSHAKE,
  HUB_ORIGIN,
  HUB_USER_AGENT,
  hubFrames,
  newCallIds,
  PING
} from "./hub-protocol.ts";

export interface HubSocketHandlers {
  onOpen(): void;
  onText(data: string): void;
  onError(reason: string): void;
  onClose(code: number, reason: string): void;
}

export interface HubSocket {
  send(text: string): void;
  close(): void;
}

/** The seam tests fake: opens a socket to `url` and reports into `handlers`. */
export type OpenHubSocket = (connection: { url: string; handlers: HubSocketHandlers }) => HubSocket;

export interface HubTimings {
  /** Opening the socket, and the hub's handshake answer. */
  readonly timeoutMs: number;
  readonly answerTimeoutMs: number;
  readonly pingIntervalMs: number;
}

export const DEFAULT_HUB_TIMINGS: HubTimings = {
  timeoutMs: 30_000,
  answerTimeoutMs: 240_000,
  pingIntervalMs: 10_000
};

const NORMAL_CLOSURE_CODE = 1000;
const MILLISECONDS_PER_MINUTE = 60_000;

/** Node's global (undici) WebSocket, which alone takes the headers the hub insists on. */
export function openNodeHubSocket({ url, handlers }: Parameters<OpenHubSocket>[0]) {
  const socket = new WebSocket(url, {
    headers: {
      Origin: HUB_ORIGIN,
      "User-Agent": HUB_USER_AGENT
    }
  });
  socket.onopen = () => handlers.onOpen();
  socket.onmessage = event => {
    const data: unknown = event.data;
    if (typeof data === "string") {
      handlers.onText(data);
    }
  };
  socket.onerror = () => handlers.onError("The Copilot connection failed");
  socket.onclose = event => handlers.onClose(event.code, event.reason);
  return {
    send: text => socket.send(text),
    close: () => socket.close(NORMAL_CLOSURE_CODE)
  } satisfies HubSocket;
}

/**
 * One `chat` call per connection on the Copilot hub (it refuses a second call on the same socket): handshake, call,
 * then wait for the result, pinging so the hub's idle timer never drops a long answer. Aborting `signal` ends the
 * connection in flight. Node's WebSocket does not expose the HTTP status of a refused upgrade, so a failure before the
 * socket opens is reported as `token-refused` (the usual cause); the caller retries once with a fresh token.
 */
export function chatOnHub({
  token,
  prompt,
  signal,
  openSocket = openNodeHubSocket,
  timings = DEFAULT_HUB_TIMINGS
}: {
  token: AccessToken;
  prompt: string;
  signal: AbortSignal;
  openSocket?: OpenHubSocket;
  timings?: HubTimings;
}) {
  return new Promise<HubOutcome>(resolve => {
    const ids = newCallIds();
    const timers: {
      handshake?: ReturnType<typeof setTimeout>;
      answer?: ReturnType<typeof setTimeout>;
      ping?: ReturnType<typeof setInterval>;
    } = {};
    const link: { socket: HubSocket | undefined } = { socket: undefined };
    let isOpen = false;
    let isFinished = false;

    function finish(outcome: HubOutcome) {
      if (isFinished) {
        return;
      }

      isFinished = true;
      clearTimeout(timers.handshake);
      clearTimeout(timers.answer);
      clearInterval(timers.ping);
      signal.removeEventListener("abort", onAbort);
      try {
        link.socket?.close();
      } catch {
        // already closed
      }
      resolve(outcome);
    }

    function onAbort() {
      finish({ kind: "cancelled" });
    }

    function startCall() {
      if (timers.ping !== undefined) {
        return;
      }

      clearTimeout(timers.handshake);
      link.socket?.send(
        chatCall({
          ids,
          prompt
        })
      );
      timers.answer = setTimeout(
        () =>
          finish({
            kind: "failed",
            reason: `Microsoft Copilot did not answer within ${Math.round(timings.answerTimeoutMs / MILLISECONDS_PER_MINUTE)} min`
          }),
        timings.answerTimeoutMs
      );
      timers.ping = setInterval(() => link.socket?.send(PING), timings.pingIntervalMs);
    }

    if (signal.aborted) {
      onAbort();
      return;
    }

    signal.addEventListener("abort", onAbort);
    const seconds = Math.round(timings.timeoutMs / 1000);
    timers.handshake = setTimeout(
      () =>
        finish({
          kind: "failed",
          reason: `The Copilot hub did not answer within ${seconds} s`
        }),
      timings.timeoutMs
    );
    link.socket = openSocket({
      url: chatUrl({
        ids,
        token
      }),
      handlers: {
        onOpen() {
          isOpen = true;
          link.socket?.send(HANDSHAKE);
        },
        onText(data) {
          for (const frame of hubFrames(data)) {
            switch (frame.kind) {
              case "handshake-accepted":
                startCall();
                break;
              case "result":
                finish(frame.outcome);
                break;
              case "ended":
                finish({
                  kind: "failed",
                  reason: frame.reason
                });
                break;
              case "other":
                break;
            }
          }
        },
        onError(reason) {
          finish(
            isOpen
              ? {
                  kind: "failed",
                  reason
                }
              : { kind: "token-refused" }
          );
        },
        onClose(code, reason) {
          finish(
            isOpen
              ? {
                  kind: "failed",
                  reason: `The Copilot hub closed the connection (${code} ${reason})`.trim()
                }
              : { kind: "token-refused" }
          );
        }
      }
    });
  });
}
