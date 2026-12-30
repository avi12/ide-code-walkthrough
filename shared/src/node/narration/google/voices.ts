import { decodeMp3 } from "@/shared/src/audio/decode-mp3.ts";
import { getLocale } from "@/shared/src/i18n/index.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { ACCENT_TEXT, accentOf } from "@/shared/src/node/narration/accent/accent.ts";
import { signInInBrowser } from "@/shared/src/node/narration/site/site-sign-in.ts";
import type { SignInOptions } from "@/shared/src/node/narration/site/site-sign-in.ts";
import { ChunkOutcomeKind } from "@/shared/src/node/narration/voice-client.ts";
import type { ServerVoice } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import { createVoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";

import { createGoogleSpeech } from "./speech.ts";
import { GEMINI_URL, GOOGLE_SIGN_IN_URL, googleSession, readGoogleVoices } from "./voice-list.ts";

const say = createGoogleSpeech();

/** The accent of a voice Google says nothing of, from a sentence of our own that Google's service says with it. */
async function hearAccent({ serverId }: ServerVoice) {
  const outcome = await say({
    text: ACCENT_TEXT,
    voice: serverId
  });
  return outcome.kind === ChunkOutcomeKind.SPOKEN ? accentOf(await decodeMp3(outcome.audio)) : undefined;
}

/** The one store of this process: the sign-in saves into it and the voices are read from it. */
export const googleVoices = createVoiceListStore({
  provider: VoiceProvider.GOOGLE,
  isSignedIn: googleSession.isSignedIn,
  hearAccent,
  fetch: locale => readGoogleVoices({ locale })
});

/** Signs in to Google, which only its list needs: its voices speak for anybody. */
export async function signInToGoogle(options: SignInOptions) {
  await googleVoices.keep(
    await signInInBrowser({
      ...options,
      url: GOOGLE_SIGN_IN_URL,
      signedInUrl: GEMINI_URL,
      session: googleSession,
      read: () => readGoogleVoices({ locale: getLocale() })
    })
  );
}
