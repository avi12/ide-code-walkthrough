import { NetworkLoss } from "@/shared/src/net/network-failure.ts";
import type { AccessToken } from "@/shared/src/node/copilot/auth/access.ts";
import { openNodeWebSocket } from "@/shared/src/node/web-socket.ts";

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
import { HubOutcomeKind } from "./hub-protocol.ts";
import { HubFrameKind } from "./hub-protocol.ts";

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
  const socket = openNodeWebSocket({
    url,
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
    let isCallSent = false;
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
      finish({ kind: HubOutcomeKind.CANCELLED });
    }

    /** The hub failed the call: worth sending again only while the prompt has not gone out. */
    function lost(reason: string) {
      finish({
        kind: HubOutcomeKind.FAILED,
        reason,
        network: isCallSent ? NetworkLoss.DROPPED : NetworkLoss.UNSENT
      });
    }

    /** Gives up on an answer after that long without a word of it, so a long answer survives. */
    function awaitAnswer() {
      clearTimeout(timers.answer);
      timers.answer = setTimeout(
        () =>
          finish({
            kind: HubOutcomeKind.FAILED,
            reason: `Microsoft Copilot did not answer within ${Math.round(timings.answerTimeoutMs / MILLISECONDS_PER_MINUTE)} min`
          }),
        timings.answerTimeoutMs
      );
    }

    function startCall() {
      if (timers.ping !== undefined) {
        return;
      }

      clearTimeout(timers.handshake);
      isCallSent = true;
      link.socket?.send(
        chatCall({
          ids,
          prompt
        })
      );
      awaitAnswer();
      timers.ping = setInterval(() => link.socket?.send(PING), timings.pingIntervalMs);
    }

    if (signal.aborted) {
      onAbort();
      return;
    }

    signal.addEventListener("abort", onAbort);
    const seconds = Math.round(timings.timeoutMs / 1000);
    timers.handshake = setTimeout(() => lost(`The Copilot hub did not answer within ${seconds} s`), timings.timeoutMs);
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
          // The hub's own pings say nothing about the answer
          const isAnswerArriving = isCallSent && data !== PING;
          if (isAnswerArriving) {
            awaitAnswer();
          }

          for (const frame of hubFrames(data)) {
            switch (frame.kind) {
              case HubFrameKind.HANDSHAKE_ACCEPTED:
                startCall();
                break;
              case HubFrameKind.RESULT:
                finish(frame.outcome);
                break;
              case HubFrameKind.ENDED:
                finish({
                  kind: HubOutcomeKind.FAILED,
                  reason: frame.reason
                });
                break;
              case HubFrameKind.OTHER:
                break;
            }
          }
        },
        onError(reason) {
          if (isOpen) {
            lost(reason);
          } else {
            finish({ kind: HubOutcomeKind.TOKEN_REFUSED });
          }
        },
        onClose(code, reason) {
          if (isOpen) {
            lost(`The Copilot hub closed the connection (${code} ${reason})`.trim());
          } else {
            finish({ kind: HubOutcomeKind.TOKEN_REFUSED });
          }
        }
      }
    });
  });
}
