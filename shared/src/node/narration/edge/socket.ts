import { randomUUID } from "node:crypto";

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
import { SynthesisKind } from "@/shared/src/narration/speech/types.ts";
import { converse } from "@/shared/src/node/narration/speech-socket.ts";
import type { OpenSocket } from "@/shared/src/node/narration/speech-socket.ts";
import { failedAttempt, speakWithRetry } from "@/shared/src/node/narration/voice-client.ts";
import type { ChunkAttempt, ChunkRequest } from "@/shared/src/node/narration/voice-client.ts";

import { EDGE_USER_AGENT, SEC_MS_GEC_VERSION, secMsGec, SYNTHESIZE_URL, TRUSTED_CLIENT_TOKEN } from "./constants.ts";

/** The close code the service answers a voice it does not offer with. */
const REFUSED_VOICE_CLOSE_CODE = 1007;
/** A connection that says nothing for this long is gone; a long chunk keeps talking, so it survives. */
const IDLE_TIMEOUT_MILLISECONDS = 15_000;

function createId() {
  return randomUUID().replaceAll("-", "");
}

/** The three credentials ride the query string, which the gateway reads as readily as headers. */
function synthesizeUrl(now: Date) {
  const parameters = new URLSearchParams({
    "Ocp-Apim-Subscription-Key": TRUSTED_CLIENT_TOKEN,
    "Sec-MS-GEC": secMsGec(now.getTime()),
    "Sec-MS-GEC-Version": SEC_MS_GEC_VERSION,
    ConnectionId: createId()
  });
  return `${SYNTHESIZE_URL}?${parameters}`;
}

/** What tests replace of a request's surroundings. */
export interface EdgeSeams {
  openSocket?: OpenSocket;
  now?: () => Date;
}

/** One socket per request, as Edge opens it: speech.config, then the SSML, then frames until turn.end. */
async function attemptChunk({ text, voice, rate, openSocket, now = () => new Date() }: ChunkRequest & EdgeSeams) {
  const audioParts: Uint8Array[] = [];
  const words: SpokenWord[] = [];
  const failure = await converse({
    url: synthesizeUrl(now()),
    // The gateway turns down any handshake without it
    headers: {
      "User-Agent": EDGE_USER_AGENT
    },
    openSocket,
    silenceMs: IDLE_TIMEOUT_MILLISECONDS,
    silent: failedAttempt({
      reason: "The Read Aloud service stopped answering",
      isDropped: true
    }),
    unreachable: "The Read Aloud service refused the connection",
    createConversation: end => ({
      requests: () => [
        configMessage({ timestamp: frameTimestamp(now()) }),
        ssmlMessage({
          requestId: createId(),
          ssml: buildSsml({
            text,
            voice,
            rate
          }),
          timestamp: frameTimestamp(now())
        })
      ],
      onText(data) {
        const { path, body } = parseTextFrame(data);
        if (path === FramePath.TURN_END) {
          end();
          return;
        }

        if (path !== FramePath.AUDIO_METADATA) {
          return;
        }

        const metadata = parseWordMetadata(body);
        if (metadata.ok) {
          words.push(...metadata.value);
        } else {
          end(failedAttempt({ reason: `Unreadable word timings: ${metadata.error}` }));
        }
      },
      onBinary(data) {
        const frame = parseBinaryFrame(data);
        if (frame?.path === FramePath.AUDIO) {
          audioParts.push(frame.audio);
        }
      },
      onClose(code) {
        end(
          failedAttempt(
            code === REFUSED_VOICE_CLOSE_CODE
              ? { reason: `The Read Aloud service does not speak in voice ${voice}` }
              : {
                  reason: `Connection dropped before the audio finished (${code})`,
                  isDropped: true
                }
          )
        );
      }
    })
  });
  return (failure ?? {
    outcome: {
      kind: SynthesisKind.SPOKEN,
      audio: new Uint8Array(Buffer.concat(audioParts)),
      words
    },
    isDropped: false
  }) satisfies ChunkAttempt;
}

/** Synthesizes one chunk; the gateway answers a share of handshakes with 429, and takes the same request a moment later. */
export async function synthesizeChunk(request: ChunkRequest & EdgeSeams) {
  const { outcome } = await speakWithRetry(() => attemptChunk(request));
  return outcome;
}
