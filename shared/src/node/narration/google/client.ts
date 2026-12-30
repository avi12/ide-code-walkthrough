import { translate } from "@/shared/src/i18n/index.ts";
import { PROVIDER_NAMES, VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { failedOutcome } from "@/shared/src/node/narration/voice-client.ts";
import type { ChunkRequest, VoiceClient, VoiceList } from "@/shared/src/node/narration/voice-client.ts";
import { spokenVoice } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";
import type { VoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";

import { shippedGoogleVoices } from "./shipped-voices.ts";
import { createGoogleSpeech } from "./speech.ts";
import { googleVoices } from "./voices.ts";

/** The server stops 45 seconds into a request, whatever is left of the text; the slowest language gets through this. */
const MAX_REQUEST_LENGTH = 500;
const MP3_BITS_PER_SECOND = 64_000;
/** Ours, not the service's: with requests this short, a long answer would otherwise be waited for piece by piece. */
const PARALLEL_REQUESTS = 4;

/** Google's voices, which need no account. A text comes here only when the listener picked one of them. */
export function createGoogleClient({
  voices = googleVoices,
  ...service
}: Parameters<typeof createGoogleSpeech>[0] & {
  voices?: Pick<VoiceListStore, "load">;
} = {}) {
  const say = createGoogleSpeech(service);

  /** Google's own list where the listener signed in for it, otherwise the one that ships. */
  async function listed() {
    const kept = await voices.load();
    return {
      voices: kept ?? shippedGoogleVoices(),
      isSignedIn: kept !== undefined
    } satisfies VoiceList;
  }

  async function synthesize({ text, voice }: Omit<ChunkRequest, "rate">) {
    const spoken = spokenVoice({
      voices: (await listed()).voices,
      name: voice
    });
    if (spoken === undefined) {
      return failedOutcome(translate("voices_unavailable", PROVIDER_NAMES[VoiceProvider.GOOGLE]));
    }

    return say({
      text,
      voice: spoken.serverId
    });
  }

  return {
    maxChunkLength: MAX_REQUEST_LENGTH,
    parallelRequests: PARALLEL_REQUESTS,
    bitsPerSecond: MP3_BITS_PER_SECOND,
    // No speed setting of the service was found
    isRateInAudio: false,
    voiceList: listed,
    synthesize
  } satisfies VoiceClient;
}
