import { translate } from "@/shared/src/i18n/index.ts";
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
  hubFailure,
  HubFrameKind,
  hubFrames,
  HubOutcomeKind,
  MICROSOFT_COPILOT_NAME,
  newCallIds,
  PING
} from "./hub-protocol.ts";

export interface HubSocketHandlers {
  onOpen(): void;
  onText(data: string): void;
  onError(reason: string): void;
  onClose(code: number, reason: string): void;
}

interface HubSocket {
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

const DEFAULT_HUB_TIMINGS: HubTimings = {
  timeoutMs: 30_000,
  answerTimeoutMs: 240_000,
  pingIntervalMs: 10_000
};

const NORMAL_CLOSURE_CODE = 1000;

/** Node's global (undici) WebSocket, which alone takes the headers the hub insists on. */
function openNodeHubSocket({ url, handlers }: Parameters<OpenHubSocket>[0]) {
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
    if (signal.aborted) {
      resolve({ kind: HubOutcomeKind.CANCELLED });
      return;
    }

    const ids = newCallIds();
    let answerTimer: ReturnType<typeof setTimeout> | undefined;
    let pingTimer: ReturnType<typeof setInterval> | undefined;
    let isOpen = false;
    let isCallSent = false;
    let isFinished = false;

    function finish(outcome: HubOutcome) {
      if (isFinished) {
        return;
      }

      isFinished = true;
      clearTimeout(handshakeTimer);
      clearTimeout(answerTimer);
      clearInterval(pingTimer);
      signal.removeEventListener("abort", onAbort);
      try {
        socket.close();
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

    /** The socket failed or closed; one that never opened was most likely refused for its token. */
    function socketEnded(reason: string) {
      if (isOpen) {
        lost(reason);
      } else {
        finish({ kind: HubOutcomeKind.TOKEN_REFUSED });
      }
    }

    /** Gives up on an answer after that long without a word of it, so a long answer survives. */
    function awaitAnswer() {
      clearTimeout(answerTimer);
      answerTimer = setTimeout(
        () => finish(hubFailure(translate("error_timed_out", MICROSOFT_COPILOT_NAME))),
        timings.answerTimeoutMs
      );
    }

    function startCall() {
      if (isCallSent) {
        return;
      }

      clearTimeout(handshakeTimer);
      isCallSent = true;
      socket.send(
        chatCall({
          ids,
          prompt
        })
      );
      awaitAnswer();
      pingTimer = setInterval(() => socket.send(PING), timings.pingIntervalMs);
    }

    signal.addEventListener("abort", onAbort);
    const seconds = Math.round(timings.timeoutMs / 1000);
    const handshakeTimer = setTimeout(
      () => lost(`The Copilot hub did not answer within ${seconds} s`),
      timings.timeoutMs
    );
    const socket = openSocket({
      url: chatUrl({
        ids,
        token
      }),
      handlers: {
        onOpen() {
          isOpen = true;
          socket.send(HANDSHAKE);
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
                finish(hubFailure(frame.reason));
                break;
              case HubFrameKind.OTHER:
                break;
            }
          }
        },
        onError: socketEnded,
        onClose(code, reason) {
          socketEnded(`The Copilot hub closed the connection (${code} ${reason})`.trim());
        }
      }
    });
  });
}
