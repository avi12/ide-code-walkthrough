import { translate } from "@/shared/src/i18n/index.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { failedAttempt, refusedOutcome, signedOutReason } from "@/shared/src/node/narration/voice-client.ts";
import type { ChunkRequest, VoiceClient } from "@/shared/src/node/narration/voice-client.ts";
import { listResult } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";
import type { VoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";

import { createGoogleSpeech } from "./speech.ts";
import { googleVoices } from "./voices.ts";

/** The server stops 45 seconds into a request, whatever is left of the text; the slowest language gets through this. */
const MAX_REQUEST_LENGTH = 500;
const MP3_BITS_PER_SECOND = 64_000;
/** Ours, not the service's: with requests this short, a long answer would otherwise be waited for piece by piece. */
const PARALLEL_REQUESTS = 4;

/** Google's voices, anonymous. A text comes here only when the listener picked one of them. */
export function createGoogleClient({
  voices = googleVoices,
  ...service
}: Parameters<typeof createGoogleSpeech>[0] & {
  voices?: Pick<VoiceListStore, "load">;
} = {}) {
  const say = createGoogleSpeech(service);

  async function synthesize({ text, voice, signal }: Omit<ChunkRequest, "rate">) {
    const listed = await voices.load();
    if (listed === undefined) {
      return failedAttempt({ reason: signedOutReason(VoiceProvider.GOOGLE) }).outcome;
    }

    const known = listed.find(({ shortName }) => shortName === voice);
    if (known === undefined) {
      return refusedOutcome(translate("narration_google_unknown_voice", voice));
    }

    return say({
      text,
      voice: known.serverId,
      signal
    });
  }

  return {
    maxChunkLength: MAX_REQUEST_LENGTH,
    parallelRequests: PARALLEL_REQUESTS,
    bitsPerSecond: MP3_BITS_PER_SECOND,
    // No speed setting of the service was found
    isRateInAudio: false,
    voiceList: async () =>
      listResult({
        provider: VoiceProvider.GOOGLE,
        voices: await voices.load()
      }),
    synthesize
  } satisfies VoiceClient;
}
