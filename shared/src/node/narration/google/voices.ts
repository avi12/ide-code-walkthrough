import { decodeMp3 } from "@/shared/src/audio/decode-mp3.ts";
import { SynthesisKind } from "@/shared/src/narration/speech/types.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { ACCENT_TEXT, accentOf } from "@/shared/src/node/narration/accent/accent.ts";
import type { ServerVoice } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import { createVoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";

import { googleKeys } from "./api-key.ts";
import { readPublicVoices } from "./public-list.ts";
import { createGoogleSpeech } from "./speech.ts";
import { readGoogleVoices } from "./voice-list.ts";

const say = createGoogleSpeech();

/** The accent of a voice Google says nothing of, from a sentence of our own that Google's service says with it. */
async function hearAccent({ serverId }: ServerVoice) {
  const outcome = await say({
    text: ACCENT_TEXT,
    voice: serverId
  });
  return outcome.kind === SynthesisKind.SPOKEN ? accentOf(await decodeMp3(outcome.audio)) : undefined;
}

/** The one store of this process: the sign-in saves into it and the voices are read from it. */
export const googleVoices = createVoiceListStore({
  provider: VoiceProvider.GOOGLE,
  hearAccent,
  fetch: () => readGoogleVoices(),
  fetchPublic: () => readPublicVoices({ fetchPage: googleKeys.fetchPage })
});
