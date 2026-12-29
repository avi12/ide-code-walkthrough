import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { createVoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";

import { claudeSessionStore } from "./session-store.ts";
import { fetchClaudeVoices } from "./voice-list.ts";

/** The one store of this process: the sign-in saves into it and the voices are read from it. */
export const claudeVoices = createVoiceListStore({
  provider: VoiceProvider.CLAUDE,
  async fetch() {
    const session = await claudeSessionStore.load();
    return session === undefined ? undefined : fetchClaudeVoices(session);
  }
});
