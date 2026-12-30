import { decodeMp3 } from "@/shared/src/audio/index.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { sanitizeText } from "@/shared/src/narration/index.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { spokenWav } from "@/shared/src/node/narration/spoken-wav.ts";
import { failedAttempt, signedOutReason } from "@/shared/src/node/narration/voice-client.ts";
import type { ChunkRequest, VoiceClient } from "@/shared/src/node/narration/voice-client.ts";
import type { ServerVoiceId } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import { listResult, spokenVoice } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";
import type { VoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";
import { errorText } from "@/shared/src/text.ts";

import { AnswerKind, askChatGpt } from "./service.ts";
import type { ChatGptAnswer } from "./service.ts";
import { chatGptVoices, chatGptVoicesFrom } from "./voices.ts";

/** As the site cuts its own texts. */
const MAX_REQUEST_LENGTH = 4096;

/** A text, and the voice to set in the account to read it in; absent to read it in the one the account has. */
interface SpeakRequest {
  readonly text: string;
  readonly voice?: ServerVoiceId;
}

function failed(reason: string) {
  return failedAttempt({ reason: translate("narration_chatgpt_failed", reason) }).outcome;
}

/** ChatGPT's voice. A text comes here only when the listener picked it, and only a signed-in one is spoken. */
export function createChatGptClient({
  voices = chatGptVoices,
  ask = askChatGpt
}: {
  voices?: Pick<VoiceListStore, "load" | "keep">;
  /** The seam tests fake. */
  ask?: (request: SpeakRequest) => Promise<ChatGptAnswer>;
} = {}) {
  /** The pickers show the account's voice from the kept list, and it may have been changed since: here, or in ChatGPT. */
  async function keepAccountVoice(answer: Parameters<typeof chatGptVoicesFrom>[0]) {
    const kept = await voices.load();
    const known = kept?.find(({ isAccountVoice = false }) => isAccountVoice)?.serverId;
    const changed = known === answer.accountVoice ? undefined : chatGptVoicesFrom(answer);
    if (changed !== undefined) {
      await voices.keep(changed);
    }
  }

  async function synthesize({ text, voice }: Pick<ChunkRequest, "text" | "voice">) {
    const spoken = spokenVoice({
      voices: await voices.load(),
      name: voice
    });
    if (spoken === undefined) {
      return failedAttempt({ reason: signedOutReason(VoiceProvider.CHATGPT) }).outcome;
    }

    const spokenText = sanitizeText(text);
    // Setting a voice changes all of ChatGPT, so only the one the listener picked is set, never one that stands in for it
    const isPicked = spoken.shortName === voice;
    try {
      const answer = await ask({
        text: spokenText,
        ...(isPicked ? { voice: spoken.serverId } : {})
      });
      if (answer.kind === AnswerKind.FAILED) {
        return failed(answer.reason);
      }

      if (answer.kind !== AnswerKind.ANSWERED) {
        return failedAttempt({ reason: signedOutReason(VoiceProvider.CHATGPT) }).outcome;
      }

      await keepAccountVoice(answer).catch((error: unknown) =>
        console.warn("ChatGPT's voices could not be kept", error)
      );
      return spokenWav({
        clip: await decodeMp3(answer.audio ?? new Uint8Array()),
        text: spokenText
      });
    } catch (error) {
      return failed(errorText(error));
    }
  }

  return {
    maxChunkLength: MAX_REQUEST_LENGTH,
    parallelRequests: 1,
    bitsPerSecond: undefined,
    // No speed setting of the service was found
    isRateInAudio: false,
    voiceList: async () =>
      listResult({
        provider: VoiceProvider.CHATGPT,
        voices: await voices.load()
      }),
    synthesize
  } satisfies VoiceClient;
}
