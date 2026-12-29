import { base64ToBytes, decodeMp3 } from "@/shared/src/audio/index.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { sanitizeText } from "@/shared/src/narration/index.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { readSignedIn } from "@/shared/src/node/narration/browser-sign-in.ts";
import { spokenWav } from "@/shared/src/node/narration/spoken-wav.ts";
import { failedAttempt, signedOutReason } from "@/shared/src/node/narration/voice-client.ts";
import type { ChunkRequest, VoiceClient } from "@/shared/src/node/narration/voice-client.ts";
import { listResult } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";
import type { VoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";
import { errorText } from "@/shared/src/text.ts";

import { AnswerKind, askChatGpt } from "./page.ts";
import type { ChatGptAnswer } from "./page.ts";
import { accountVoices, chatGptVoices } from "./voices.ts";

/** As the site cuts its own texts. */
const MAX_REQUEST_LENGTH = 4096;

function askSignedIn(text: string) {
  return readSignedIn(devtools =>
    askChatGpt({
      devtools,
      text
    })
  );
}

function failed(reason: string) {
  return failedAttempt({ reason: translate("narration_chatgpt_failed", reason) }).outcome;
}

/** ChatGPT's voice. A text comes here only when the listener picked it, and only a signed-in one is spoken. */
export function createChatGptClient({
  voices = chatGptVoices,
  ask = askSignedIn
}: {
  voices?: VoiceListStore;
  /** The seam tests fake. */
  ask?: (text: string) => Promise<ChatGptAnswer | undefined>;
} = {}) {
  async function synthesize({ text }: Pick<ChunkRequest, "text">) {
    if ((await voices.load()) === undefined) {
      return failedAttempt({ reason: signedOutReason(VoiceProvider.CHATGPT) }).outcome;
    }

    const spokenText = sanitizeText(text);
    try {
      const answer = await ask(spokenText);
      if (answer?.kind === AnswerKind.FAILED) {
        return failed(answer.reason);
      }

      if (answer?.kind !== AnswerKind.ANSWERED) {
        return failedAttempt({ reason: signedOutReason(VoiceProvider.CHATGPT) }).outcome;
      }

      // The listener may have set another voice in ChatGPT meanwhile: the list then names the one just heard
      if (answer.voice !== undefined) {
        await voices.keep(accountVoices(answer));
      }

      return spokenWav({
        clip: await decodeMp3(base64ToBytes(answer.audio ?? "")),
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
