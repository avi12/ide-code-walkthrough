import { ANY_LANGUAGE, DESCRIPTION_SEPARATOR } from "@/shared/src/narration/speech/types.ts";
import { VOICE_PREFIXES, VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { readSignedIn, signInInBrowser } from "@/shared/src/node/narration/browser-sign-in.ts";
import { serverVoiceSchema } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import { createVoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";

import { AnswerKind, askChatGpt, CHATGPT_SIGN_IN_URL, CHATGPT_SIGNED_IN_URL } from "./page.ts";
import type { ChatGptAnswer } from "./page.ts";

/**
 * Every voice the account offers, described as ChatGPT describes it. The service reads a text only in the voice set in
 * the account, so picking one of these later switches the account to it (see the client); there is no per-text voice.
 */
export function chatGptVoicesFrom({ voices }: Extract<ChatGptAnswer, { kind: typeof AnswerKind.ANSWERED }>) {
  const listed = voices.map(voice => {
    const description = [voice.description, voice.accent].filter(Boolean).join(DESCRIPTION_SEPARATOR);
    return serverVoiceSchema.parse({
      serverId: voice.voice,
      shortName: `${VOICE_PREFIXES.chatgpt}${voice.voice}`,
      displayName: voice.name,
      locale: ANY_LANGUAGE,
      ...(description === "" ? {} : { description })
    });
  });
  return listed.length === 0 ? undefined : listed;
}

async function readVoices(devtools: Parameters<typeof askChatGpt>[0]["devtools"]) {
  const answer = await askChatGpt({ devtools });
  switch (answer.kind) {
    case AnswerKind.ANSWERED:
      return chatGptVoicesFrom(answer);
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
