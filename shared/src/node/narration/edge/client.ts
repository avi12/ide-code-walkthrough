import { HttpMethod, HttpOutcomeKind, HttpStatus, send } from "@/shared/src/agent/api/transports/http.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { parseVoiceList } from "@/shared/src/narration/index.ts";
import type { VoiceListResult } from "@/shared/src/narration/index.ts";
import { VoiceListKind } from "@/shared/src/narration/speech/types.ts";
import { RETRY_POLICIES } from "@/shared/src/net/retry.ts";
import type { VoiceClient } from "@/shared/src/node/narration/voice-client.ts";

import { EDGE_USER_AGENT, TRUSTED_CLIENT_TOKEN, VOICES_URL } from "./constants.ts";
import { openEdgeSocket, synthesizeChunk } from "./socket.ts";
import type { OpenSocket } from "./socket.ts";

const VOICE_LIST_TIMEOUT_MS = 10_000;
/** Ours, not the service's. */
const MAX_CHUNK_LENGTH = 3000;
/** The mp3 format asked for says it in its name. */
const MP3_BITS_PER_SECOND = 48_000;

export type FetchText = (request: { url: string; userAgent: string }) => Promise<{
  status: number;
  body: string;
}>;

async function fetchText({ url, userAgent }: Parameters<FetchText>[0]) {
  const outcome = await send({
    url,
    method: HttpMethod.GET,
    headers: {
      "User-Agent": userAgent
    },
    timeoutMs: VOICE_LIST_TIMEOUT_MS,
    retry: RETRY_POLICIES.request
  });
  if (outcome.kind !== HttpOutcomeKind.RESPONSE) {
    throw new Error(translate("error_unreachable", new URL(url).host));
  }

  return outcome;
}

function listFailed(reason: string) {
  return {
    kind: VoiceListKind.FAILED,
    reason
  } satisfies VoiceListResult;
}

/**
 * The Microsoft Edge Read Aloud client, anonymous (Edge's trusted client key and Sec-MS-GEC). The Kotlin plugin's
 * MSAL sign-in fallback is not ported: it needs Windows, a PowerShell helper and `msalruntime.dll`, and no Read
 * Aloud scope is known to accept an account token.
 */
export function createEdgeClient({
  openSocket = openEdgeSocket,
  fetchVoiceText = fetchText,
  now = () => new Date()
}: {
  openSocket?: OpenSocket;
  fetchVoiceText?: FetchText;
  now?: () => Date;
} = {}) {
  let cachedVoices: VoiceListResult | undefined;

  async function fetchVoiceList() {
    const query = new URLSearchParams({ trustedclienttoken: TRUSTED_CLIENT_TOKEN });
    let response: Awaited<ReturnType<FetchText>>;
    try {
      response = await fetchVoiceText({
        url: `${VOICES_URL}?${query}`,
        userAgent: EDGE_USER_AGENT
      });
    } catch (error) {
      return listFailed(`Couldn't get the voice list: ${error instanceof Error ? error.message : String(error)}`);
    }

    if (response.status !== HttpStatus.OK) {
      return listFailed(`Couldn't get the voice list (${response.status})`);
    }

    const parsed = parseVoiceList(response.body);
    return (
      parsed.ok
        ? {
            kind: VoiceListKind.VOICES,
            voices: parsed.value
          }
        : listFailed(parsed.error)
    ) satisfies VoiceListResult;
  }

  return {
    maxChunkLength: MAX_CHUNK_LENGTH,
    // Its gateway turns a share of connections down as it is
    parallelRequests: 1,
    bitsPerSecond: MP3_BITS_PER_SECOND,
    isRateInAudio: true,
    /** Kept once fetched, fetched again after a failure. */
    async voiceList() {
      if (cachedVoices?.kind === VoiceListKind.VOICES) {
        return cachedVoices;
      }

      cachedVoices = await fetchVoiceList();
      return cachedVoices;
    },
    synthesize: request =>
      synthesizeChunk({
        ...request,
        openSocket,
        now
      })
  } satisfies VoiceClient;
}
