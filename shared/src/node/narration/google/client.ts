import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { signedOutOutcome } from "@/shared/src/node/narration/voice-client.ts";
import type { ChunkRequest, VoiceClient, VoiceList } from "@/shared/src/node/narration/voice-client.ts";
import { spokenVoice } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";
import type { VoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";

import { createGoogleSpeech } from "./speech.ts";
import { googleSession } from "./voice-list.ts";
import { googleVoices } from "./voices.ts";

/** The server stops 45 seconds into a request, whatever is left of the text; the slowest language gets through this. */
const MAX_REQUEST_LENGTH = 500;
const MP3_BITS_PER_SECOND = 64_000;
/** Ours, not the service's: with requests this short, a long answer would otherwise be waited for piece by piece. */
const PARALLEL_REQUESTS = 4;

/**
 * Google's voices. Only their list takes an account, once: from then on they speak for anybody. A text comes here only
 * when the listener picked one of them.
 */
export function createGoogleClient({
  voices = googleVoices,
  isSignedIn = googleSession.isSignedIn,
  ...service
}: Parameters<typeof createGoogleSpeech>[0] & {
  voices?: Pick<VoiceListStore, "load">;
  isSignedIn?: () => Promise<boolean>;
} = {}) {
  const say = createGoogleSpeech(service);

  async function voiceList() {
    const listed = await voices.load();
    return (
      listed &&
      ({
        voices: listed,
        isSignedIn: await isSignedIn()
      } satisfies VoiceList)
    );
  }

  async function synthesize({ text, voice }: Omit<ChunkRequest, "rate">) {
    const spoken = spokenVoice({
      voices: await voices.load(),
      name: voice
    });
    if (spoken === undefined) {
      return signedOutOutcome(VoiceProvider.GOOGLE);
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
    voiceList,
    synthesize
  } satisfies VoiceClient;
}
