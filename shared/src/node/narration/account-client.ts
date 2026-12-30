import { encodeWav } from "@/shared/src/audio/index.ts";
import type { PcmClip } from "@/shared/src/audio/index.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { sanitizeText } from "@/shared/src/narration/index.ts";
import { SynthesisKind } from "@/shared/src/narration/speech/types.ts";
import { PROVIDER_NAMES } from "@/shared/src/narration/speech/voice-provider.ts";
import type { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { errorText } from "@/shared/src/text.ts";

import { expiredOutcome, signedOutOutcome } from "./voice-client.ts";
import type { ChunkOutcome, ChunkRequest, VoiceClient } from "./voice-client.ts";
import type { ServerVoiceId } from "./voice-lists/server-voice.ts";
import { spokenVoice } from "./voice-lists/voice-list-store.ts";
import type { VoiceListStore } from "./voice-lists/voice-list-store.ts";
import { estimateWords } from "./word-timing/estimate-words.ts";

/** A decoded answer as the speech of `text`, for a service that sends no word timings: they are estimated from its sound. */
export function spokenWav({ clip, text }: { clip: PcmClip; text: string }) {
  return {
    kind: SynthesisKind.SPOKEN,
    audio: encodeWav(clip),
    words: estimateWords({
      text,
      clip
    })
  } satisfies ChunkOutcome;
}

/** The client of a company that speaks only to a signed-in listener, in one of the voices of their account. */
export function createAccountClient({
  provider,
  maxChunkLength,
  voices,
  say,
  failed
}: {
  provider: VoiceProvider;
  maxChunkLength: number;
  voices: Pick<VoiceListStore, "load" | "hasExpired">;
  /** Undefined when nobody is signed in any more. */
  say: (speech: {
    text: string;
    voice: ServerVoiceId;
    /** False for a voice that stands in for the one the listener picked. */
    isPicked: boolean;
  }) => Promise<ChunkOutcome | undefined>;
  /** The company's own words around the reason of a failure. */
  failed: (reason: string) => ChunkOutcome;
}) {
  async function signedOut() {
    return (await voices.hasExpired())
      ? expiredOutcome(translate("voices_sign_in_expired", PROVIDER_NAMES[provider]))
      : signedOutOutcome(provider);
  }

  async function synthesize({ text, voice }: Pick<ChunkRequest, "text" | "voice">) {
    const spoken = spokenVoice({
      voices: await voices.load(),
      name: voice
    });
    if (spoken === undefined) {
      return signedOut();
    }

    try {
      const outcome = await say({
        text: sanitizeText(text),
        voice: spoken.serverId,
        isPicked: spoken.shortName === voice
      });
      return outcome ?? (await signedOut());
    } catch (error) {
      return failed(errorText(error));
    }
  }

  return {
    maxChunkLength,
    parallelRequests: 1,
    bitsPerSecond: undefined,
    // No speed setting of ChatGPT's was found, and Claude takes 0.7 to 1.5 only: the finished clip is brought to it
    isRateInAudio: false,
    async voiceList() {
      const listed = await voices.load();
      return (
        listed && {
          voices: listed,
          isSignedIn: true
        }
      );
    },
    synthesize
  } satisfies VoiceClient;
}
