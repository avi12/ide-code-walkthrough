import { translate } from "@/shared/src/i18n/index.ts";
import { VOICE_PREFIXES, VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import type { SiteSession } from "@/shared/src/node/narration/site-session.ts";
import { genderOf, serverVoiceSchema } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import type { ServerVoice, ServerVoiceId } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import { createVoiceListStore } from "@/shared/src/node/narration/voice-lists/voice-list-store.ts";

import { askClaude, ClaudeAnswerKind, claudeSession } from "./service.ts";
import type { ClaudeAnswer } from "./service.ts";

type ListedLanguages = Extract<ClaudeAnswer, { kind: typeof ClaudeAnswerKind.VOICES }>["languages"];

/**
 * The voices the service listed, each once, under its own language: claude.ai lists a voice beside every language it speaks,
 * and the five that speak English beside each of them, so one id is kept the first time it is seen.
 */
export function claudeVoicesFrom(languages: ListedLanguages) {
  const voices = new Map<ServerVoiceId, ServerVoice>();
  for (const language of languages) {
    if (language === null) {
      continue;
    }

    for (const voice of language.voices) {
      const isNew = voice !== null && !voices.has(serverVoiceSchema.shape.serverId.parse(voice.id));
      if (isNew) {
        const parsed = serverVoiceSchema.parse({
          serverId: voice.id,
          shortName: `${VOICE_PREFIXES.claude}${voice.id}`,
          displayName: voice.displayName,
          locale: language.code,
          gender: genderOf(voice.gender ?? "")
        });
        voices.set(parsed.serverId, parsed);
      }
    }
  }
  return voices.size === 0 ? undefined : [...voices.values()];
}

/** The voices in an answer; undefined when nobody is signed in. A check for robots or a refusal is thrown as its reason. */
export function readClaudeVoices(answer: ClaudeAnswer) {
  switch (answer.kind) {
    case ClaudeAnswerKind.VOICES:
      return claudeVoicesFrom(answer.languages);
    case ClaudeAnswerKind.SIGNED_OUT:
      return undefined;
    case ClaudeAnswerKind.CHALLENGED:
      throw new Error(translate("voices_robot_check"));
    case ClaudeAnswerKind.SEVERAL_ORGANIZATIONS:
      throw new Error(translate("narration_claude_several_organizations"));
    case ClaudeAnswerKind.REFUSED:
      throw new Error(translate("narration_claude_no_chat"));
    default:
      throw new Error(answer.kind === ClaudeAnswerKind.FAILED ? answer.reason : "");
  }
}

/** The account's voices. claude.ai lists them only to a browser, so in practice that is while signing in. */
export async function fetchClaudeVoices(session: SiteSession = claudeSession) {
  return readClaudeVoices(
    await askClaude({
      session,
      request: {
        kind: "voices"
      }
    })
  );
}

/** The one store of this process: the sign-in saves into it and the voices are read from it. */
export const claudeVoices = createVoiceListStore({
  provider: VoiceProvider.CLAUDE,
  isSignedIn: claudeSession.isSignedIn,
  fetch: () => fetchClaudeVoices()
});
