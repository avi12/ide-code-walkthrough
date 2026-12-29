import type { VoiceListResult } from "@/shared/src/narration/index.ts";
import { VoiceListKind } from "@/shared/src/narration/speech/types.ts";
import type { VoiceClient } from "@/shared/src/node/narration/voice-client.ts";
import type { VoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";
import { errorText } from "@/shared/src/text.ts";

import { synthesizeChunk } from "./socket.ts";
import type { EdgeSeams } from "./socket.ts";
import { microsoftVoices } from "./voice-list.ts";

/** Ours, not the service's. */
const MAX_CHUNK_LENGTH = 3000;
/** The mp3 format asked for says it in its name. */
const MP3_BITS_PER_SECOND = 48_000;

/**
 * The Microsoft Edge Read Aloud client, anonymous (Edge's trusted client key and Sec-MS-GEC). The Kotlin plugin's
 * MSAL sign-in fallback is not ported: it needs Windows, a PowerShell helper and `msalruntime.dll`, and no Read
 * Aloud scope is known to accept an account token.
 */
export function createEdgeClient({
  voices = microsoftVoices,
  ...seams
}: EdgeSeams & { voices?: Pick<VoiceListStore, "load"> } = {}) {
  return {
    maxChunkLength: MAX_CHUNK_LENGTH,
    // Its gateway turns a share of connections down as it is
    parallelRequests: 1,
    bitsPerSecond: MP3_BITS_PER_SECOND,
    isRateInAudio: true,
    async voiceList() {
      try {
        return {
          kind: VoiceListKind.VOICES,
          voices: (await voices.load()) ?? []
        } satisfies VoiceListResult;
      } catch (error) {
        return {
          kind: VoiceListKind.FAILED,
          reason: `Couldn't get the voice list: ${errorText(error)}`
        } satisfies VoiceListResult;
      }
    },
    synthesize: request =>
      synthesizeChunk({
        ...request,
        ...seams
      })
  } satisfies VoiceClient;
}
