// Ported from avi/reverse-engineer-edge-tts/src/lib/edge-tts/{constants,gec}.ts (see research/README.md there)
import { createHash } from "node:crypto";

import { MILLISECONDS_PER_SECOND } from "@/shared/src/narration/speech/assemble.ts";

// Not a secret: the fixed public client id every copy of Microsoft Edge sends to its Read Aloud service, the same one
// open-source Edge TTS clients use
export const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
export const VOICES_URL = "https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/voices/list";
export const SYNTHESIZE_URL = "wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1";

const EDGE_VERSION = "155.0.4283.45";
const EDGE_MAJOR_VERSION = "155";
export const SEC_MS_GEC_VERSION = `1-${EDGE_VERSION}`;

/** The gateway turns down any handshake whose User-Agent does not say `Edg/`. */
export const EDGE_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  `(KHTML, like Gecko) Chrome/${EDGE_MAJOR_VERSION}.0.0.0 Safari/537.36 Edg/${EDGE_MAJOR_VERSION}.0.0.0`;

const TICKS_PER_SECOND = 10_000_000n;
const WINDOWS_EPOCH_OFFSET_SECONDS = 11_644_473_600n;
const TOKEN_WINDOW_SECONDS = 300n;

/** SHA-256 of the Windows file time rounded down to 5 minutes (in 100 ns ticks) and the client token, upper-case hex. */
export function secMsGec(nowMilliseconds: number) {
  let seconds = BigInt(Math.floor(nowMilliseconds / MILLISECONDS_PER_SECOND)) + WINDOWS_EPOCH_OFFSET_SECONDS;
  seconds -= seconds % TOKEN_WINDOW_SECONDS;
  return createHash("sha256")
    .update(`${seconds * TICKS_PER_SECOND}${TRUSTED_CLIENT_TOKEN}`)
    .digest("hex")
    .toUpperCase();
}
