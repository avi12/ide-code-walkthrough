import { randomUUID } from "node:crypto";

import type { VoiceName } from "@/shared/src/model.ts";
import {
  buildSsml,
  configMessage,
  FramePath,
  frameTimestamp,
  parseBinaryFrame,
  parseTextFrame,
  parseWordMetadata,
  ssmlMessage
} from "@/shared/src/narration/index.ts";
import type { SpokenWord } from "@/shared/src/narration/index.ts";
import type { RatePercent } from "@/shared/src/narration/index.ts";

import { EDGE_USER_AGENT, SEC_MS_GEC_VERSION, secMsGec, SYNTHESIZE_URL, TRUSTED_CLIENT_TOKEN } from "./constants.ts";

export interface SocketHandlers {
  onOpen(): void;
  onText(data: string): void;
  onBinary(data: Uint8Array): void;
  onError(reason: string): void;
  onClose(code: number): void;
}

export interface SpeechSocket {
  send(text: string): void;
  close(): void;
}

/** The seam tests fake: opens a socket to `url` and reports into `handlers`. */
export type OpenSocket = (connection: { url: string; handlers: SocketHandlers }) => SpeechSocket;

/** What one synthesis request came back with. */
export type ChunkOutcome =
  | {
      readonly kind: "spoken";
      readonly audio: Uint8Array;
      readonly words: readonly SpokenWord[];
    }
  | {
      readonly kind: "failed";
      readonly reason: string;
    };

const NORMAL_CLOSURE_CODE = 1000;

export function createId() {
  return randomUUID().replaceAll("-", "");
}

/** The three credentials ride the query string, which the gateway reads as readily as headers. */
export function synthesizeUrl({ nowMilliseconds, connectionId }: { nowMilliseconds: number; connectionId: string }) {
  const parameters = new URLSearchParams({
    "Ocp-Apim-Subscription-Key": TRUSTED_CLIENT_TOKEN,
    "Sec-MS-GEC": secMsGec(nowMilliseconds),
    "Sec-MS-GEC-Version": SEC_MS_GEC_VERSION,
    ConnectionId: connectionId
  });
  return `${SYNTHESIZE_URL}?${parameters}`;
}

/** Node's global (undici) WebSocket, which alone takes the headers the gateway insists on. */
export function openEdgeSocket({ url, handlers }: Parameters<OpenSocket>[0]) {
  const socket = new WebSocket(url, {
    headers: {
      "User-Agent": EDGE_USER_AGENT
    }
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
  socket.onerror = () => handlers.onError("The Read Aloud service refused the connection");
  socket.onclose = event => handlers.onClose(event.code);
  return {
    send: text => socket.send(text),
    close: () => socket.close(NORMAL_CLOSURE_CODE)
  } satisfies SpeechSocket;
}

/** One socket per request, as Edge opens it: speech.config, then the SSML, then frames until turn.end. */
export function synthesizeChunk({
  text,
  voice,
  rate,
  openSocket = openEdgeSocket,
  now = () => new Date(),
  signal
}: {
  text: string;
  voice: VoiceName;
  rate: RatePercent;
  openSocket?: OpenSocket;
  now?: () => Date;
  signal?: AbortSignal;
}) {
  return new Promise<ChunkOutcome>(resolve => {
    const audioParts: Uint8Array[] = [];
    const words: SpokenWord[] = [];
    const link: { socket: SpeechSocket | undefined } = { socket: undefined };
    let isFinished = false;

    function finish(outcome: ChunkOutcome) {
      if (isFinished) {
        return;
      }

      isFinished = true;
      signal?.removeEventListener("abort", onAbort);
      link.socket?.close();
      resolve(outcome);
    }

    function onAbort() {
      finish({
        kind: "failed",
        reason: "The narration was cancelled"
      });
    }

    function concatenated() {
      const audio = new Uint8Array(audioParts.reduce((total, part) => total + part.byteLength, 0));
      let position = 0;
      for (const part of audioParts) {
        audio.set(part, position);
        position += part.byteLength;
      }
      return audio;
    }

    if (signal?.aborted === true) {
      onAbort();
      return;
    }

    signal?.addEventListener("abort", onAbort);

    const handlers: SocketHandlers = {
      onOpen() {
        link.socket?.send(configMessage({ timestamp: frameTimestamp(now()) }));
        link.socket?.send(
          ssmlMessage({
            requestId: createId(),
            ssml: buildSsml({
              text,
              voice,
              rate
            }),
            timestamp: frameTimestamp(now())
          })
        );
      },
      onText(data) {
        const frame = parseTextFrame(data);
        if (frame.path === FramePath.TURN_END) {
          finish({
            kind: "spoken",
            audio: concatenated(),
            words
          });
          return;
        }

        if (frame.path !== FramePath.AUDIO_METADATA) {
          return;
        }

        const metadata = parseWordMetadata(frame.body);
        if (!metadata.ok) {
          finish({
            kind: "failed",
            reason: `Unreadable word timings: ${metadata.error}`
          });
          return;
        }

        words.push(...metadata.value);
      },
      onBinary(data) {
        const frame = parseBinaryFrame(data);
        const isAudioFrame = frame?.path === FramePath.AUDIO && frame.audio.byteLength > 0;
        if (isAudioFrame) {
          audioParts.push(frame.audio);
        }
      },
      onError(reason) {
        finish({
          kind: "failed",
          reason
        });
      },
      onClose(code) {
        finish({
          kind: "failed",
          reason: `Connection dropped before the audio finished (${code})`
        });
      }
    };
    link.socket = openSocket({
      url: synthesizeUrl({
        nowMilliseconds: now().getTime(),
        connectionId: createId()
      }),
      handlers
    });
  });
}
