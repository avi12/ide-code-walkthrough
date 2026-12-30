import { VOICE_PREFIXES, VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import type { SiteSession } from "@/shared/src/node/narration/site/site-session.ts";
import { genderOf, serverVoiceSchema } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import type { ServerVoice, ServerVoiceId } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import { createVoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";

import { askClaudeForVoices, ClaudeAnswerKind, claudeSession, refusalReason } from "./service.ts";
import type { ListedLanguage } from "./service.ts";

/**
 * The voices the service listed, each once, under its own language: claude.ai lists a voice beside every language it speaks,
 * and the five that speak English beside each of them, so one id is kept the first time it is seen.
 */
export function claudeVoicesFrom(languages: readonly ListedLanguage[]) {
  const voices = new Map<ServerVoiceId, ServerVoice>();
  for (const { code, voices: listed } of languages) {
    for (const { id, displayName, gender = "" } of listed) {
      if (voices.has(id)) {
        continue;
      }

      voices.set(
        id,
        serverVoiceSchema.parse({
          serverId: id,
          shortName: `${VOICE_PREFIXES.claude}${id}`,
          displayName,
          locale: code,
          gender: genderOf(gender)
        })
      );
    }
  }
  return voices.size === 0 ? undefined : [...voices.values()];
}

/**
 * The account's voices; undefined when nobody is signed in. A check for robots or a refusal is thrown as its reason.
 * claude.ai lists them only to a browser, so in practice that is while signing in.
 */
export async function fetchClaudeVoices(session: SiteSession = claudeSession) {
  const answer = await askClaudeForVoices(session);
  switch (answer.kind) {
    case ClaudeAnswerKind.VOICES:
      return claudeVoicesFrom(answer.languages);
    case ClaudeAnswerKind.SIGNED_OUT:
      return undefined;
    default:
      throw new Error(refusalReason(answer));
  }
}

/** The one store of this process: the sign-in saves into it and the voices are read from it. */
export const claudeVoices = createVoiceListStore({
  provider: VoiceProvider.CLAUDE,
  isSignedIn: claudeSession.isSignedIn,
  fetch: () => fetchClaudeVoices()
});
