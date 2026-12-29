import { base64ToBytes, decodeMp3 } from "@/shared/src/audio/index.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { sanitizeText } from "@/shared/src/narration/index.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { readSignedIn } from "@/shared/src/node/narration/browser-sign-in.ts";
import { spokenWav } from "@/shared/src/node/narration/spoken-wav.ts";
import { failedAttempt, refusedOutcome, signedOutReason } from "@/shared/src/node/narration/voice-client.ts";
import type { ChunkRequest, VoiceClient } from "@/shared/src/node/narration/voice-client.ts";
import { listResult } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";
import type { VoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";
import { errorText } from "@/shared/src/text.ts";

import { AnswerKind, askChatGpt } from "./page.ts";
import type { ChatGptAnswer } from "./page.ts";
import { chatGptVoices } from "./voices.ts";

/** As the site cuts its own texts. */
const MAX_REQUEST_LENGTH = 4096;

/** A text and the account voice id it is to be read in. */
interface SpeakRequest {
  readonly text: string;
  readonly voice: string;
}

function askSignedIn({ text, voice }: SpeakRequest) {
  return readSignedIn(devtools =>
    askChatGpt({
      devtools,
      text,
      voice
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
  ask?: (request: SpeakRequest) => Promise<ChatGptAnswer | undefined>;
} = {}) {
  async function synthesize({ text, voice }: Pick<ChunkRequest, "text" | "voice">) {
    const list = await voices.load();
    const known = list?.find(({ shortName }) => shortName === voice);
    if (known === undefined) {
      // No list means nobody is signed in; a list without this voice means it is not one of ChatGPT's
      return list === undefined
        ? failedAttempt({ reason: signedOutReason(VoiceProvider.CHATGPT) }).outcome
        : refusedOutcome(translate("narration_chatgpt_unknown_voice", voice));
    }

    const spokenText = sanitizeText(text);
    try {
      const answer = await ask({
        text: spokenText,
        voice: known.serverId
      });
      if (answer?.kind === AnswerKind.FAILED) {
        return failed(answer.reason);
      }

      if (answer?.kind !== AnswerKind.ANSWERED) {
        return failedAttempt({ reason: signedOutReason(VoiceProvider.CHATGPT) }).outcome;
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
