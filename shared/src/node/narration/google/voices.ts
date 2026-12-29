import { getLocale } from "@/shared/src/i18n/index.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { readSignedIn, signInInBrowser } from "@/shared/src/node/narration/browser-sign-in.ts";
import { createVoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";

import { GOOGLE_SIGN_IN_URL, readGoogleVoices } from "./voice-list.ts";

/** The one store of this process: the sign-in saves into it and the voices are read from it. */
export const googleVoices = createVoiceListStore({
  provider: VoiceProvider.GOOGLE,
  fetch: locale =>
    readSignedIn(devtools =>
      readGoogleVoices({
        devtools,
        locale
      })
    )
});

/** Signs in to Google, which only its list needs: its voices speak for anybody. */
export async function signInToGoogle(signal?: AbortSignal) {
  await googleVoices.keep(
    await signInInBrowser({
      url: GOOGLE_SIGN_IN_URL,
      read: devtools =>
        readGoogleVoices({
          devtools,
          locale: getLocale()
        }),
      signal
    })
  );
}
