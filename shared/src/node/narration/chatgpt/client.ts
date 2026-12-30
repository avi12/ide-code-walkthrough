import { decodeMp3 } from "@/shared/src/audio/index.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { createAccountClient, spokenWav } from "@/shared/src/node/narration/account-client.ts";
import { failedOutcome, signedOutOutcome } from "@/shared/src/node/narration/voice-client.ts";
import type { VoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";

import { AnswerKind, askChatGpt } from "./service.ts";
import type { ChatGptAnswer, ChatGptRequest } from "./service.ts";
import { chatGptVoices, chatGptVoicesFrom } from "./voices.ts";

/** As the site cuts its own texts. */
const MAX_REQUEST_LENGTH = 4096;

function failed(reason: string) {
  return failedOutcome(translate("narration_chatgpt_failed", reason));
}

/** ChatGPT's voice. A text comes here only when the listener picked it, and only a signed-in one is spoken. */
export function createChatGptClient({
  voices = chatGptVoices,
  ask = askChatGpt
}: {
  voices?: Pick<VoiceListStore, "load" | "keep">;
  /** The seam tests fake. */
  ask?: (request: ChatGptRequest) => Promise<ChatGptAnswer>;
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

  return createAccountClient({
    provider: VoiceProvider.CHATGPT,
    maxChunkLength: MAX_REQUEST_LENGTH,
    voices,
    failed,
    async say({ text, voice, isPicked }) {
      const answer = await ask({
        text,
        // Setting a voice changes all of ChatGPT, so only the one the listener picked is set, never one that stands in for it
        ...(isPicked ? { voice } : {})
      });
      if (answer.kind === AnswerKind.SIGNED_OUT) {
        return signedOutOutcome(VoiceProvider.CHATGPT);
      }

      if (answer.kind === AnswerKind.FAILED) {
        return failed(answer.reason);
      }

      await keepAccountVoice(answer).catch((error: unknown) =>
        console.warn("ChatGPT's voices could not be kept", error)
      );
      return spokenWav({
        clip: await decodeMp3(answer.audio ?? new Uint8Array()),
        text
      });
    }
  });
}
