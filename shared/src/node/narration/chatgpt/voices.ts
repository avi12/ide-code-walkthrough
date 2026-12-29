import { ANY_LANGUAGE, DESCRIPTION_SEPARATOR } from "@/shared/src/narration/speech/types.ts";
import { VOICE_PREFIXES, VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { readSignedIn, signInInBrowser } from "@/shared/src/node/narration/browser-sign-in.ts";
import { serverVoiceSchema } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import { createVoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";

import { AnswerKind, askChatGpt, CHATGPT_SIGN_IN_URL, CHATGPT_SIGNED_IN_URL } from "./page.ts";
import type { ChatGptAnswer } from "./page.ts";

/** What the one voice is kept by: the account's own, whichever that is at the time. */
const ACCOUNT_VOICE = "account";

/**
 * The service takes no voice with a text: it reads in the one set in the account. So that one is all there is to pick,
 * described as ChatGPT describes it. Offering the others would mean changing the listener's voice in all of ChatGPT.
 */
export function accountVoices({ voice }: Extract<ChatGptAnswer, { kind: typeof AnswerKind.ANSWERED }>) {
  const description = [voice?.description, voice?.accent].filter(Boolean).join(DESCRIPTION_SEPARATOR);
  return [
    serverVoiceSchema.parse({
      serverId: voice?.voice ?? ACCOUNT_VOICE,
      shortName: `${VOICE_PREFIXES.chatgpt}${ACCOUNT_VOICE}`,
      displayName: voice?.name ?? "ChatGPT",
      locale: ANY_LANGUAGE,
      ...(description === "" ? {} : { description })
    })
  ];
}

async function readVoices(devtools: Parameters<typeof askChatGpt>[0]["devtools"]) {
  const answer = await askChatGpt({ devtools });
  switch (answer.kind) {
    case AnswerKind.ANSWERED:
      return accountVoices(answer);
    case AnswerKind.SIGNED_OUT:
      return undefined;
    case AnswerKind.FAILED:
      throw new Error(answer.reason);
  }
}

/** The one store of this process: the sign-in saves into it and the voice is read from it. */
export const chatGptVoices = createVoiceListStore({
  provider: VoiceProvider.CHATGPT,
  fetch: () => readSignedIn(readVoices)
});

/** Signs in at ChatGPT's own page. The sign-in stays in the browser profile, and only the voice is kept beside it. */
export async function signInToChatGpt(signal?: AbortSignal) {
  await chatGptVoices.keep(
    await signInInBrowser({
      url: CHATGPT_SIGN_IN_URL,
      signedInUrl: CHATGPT_SIGNED_IN_URL,
      read: readVoices,
      signal
    })
  );
}
