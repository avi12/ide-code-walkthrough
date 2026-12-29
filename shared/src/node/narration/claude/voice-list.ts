// The voices claude.ai's server tells Claude's own apps of: five that speak English, and for each other language its own.
// It names a gender and no other words. The answer tells of the account too, and only the voices are read from it
import { z } from "zod";

import { parseJson } from "@/shared/src/agent/tools/json.ts";
import { CLAUDE_VOICE_PREFIX } from "@/shared/src/narration/speech/voice-provider.ts";
import {
  genderOf,
  serverVoiceIdSchema,
  serverVoiceSchema
} from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import type { ServerVoice, ServerVoiceId } from "@/shared/src/node/narration/voice-lists/server-voice.ts";

import { appStartUrl, VOICES_SETTING } from "./constants.ts";
import { fetchSignedIn, findChatOrganization } from "./session.ts";
import type { BrowserSession } from "./session.ts";

const listedVoiceSchema = z.object({
  id: serverVoiceIdSchema,
  display_name: z.string().trim().min(1),
  gender: z.string().optional().catch(undefined)
});
const listedLanguageSchema = z.object({
  code: z.string().min(1),
  voices: z.array(listedVoiceSchema.nullable().catch(null))
});
const voicesSettingSchema = z.object({
  speech_input: z.object({ supported_languages: z.array(listedLanguageSchema.nullable().catch(null)) })
});
const appStartSchema = z.object({
  org_growthbook: z.object({
    features: z.object({
      [VOICES_SETTING]: z.object({
        rules: z.array(z.object({ force: z.unknown().optional() })).optional(),
        defaultValue: z.unknown().optional()
      })
    })
  })
});

/** The voices in the answer, each once; undefined when it holds none. An entry of another shape is left out. */
export function parseClaudeVoices(body: string) {
  const setting = appStartSchema.safeParse(parseJson(body)).data?.org_growthbook.features[VOICES_SETTING];
  // A setting's value is that of its first rule that has one, otherwise its default
  const value = setting?.rules?.find(({ force }) => force !== undefined)?.force ?? setting?.defaultValue;
  const languages = voicesSettingSchema.safeParse(value).data?.speech_input.supported_languages ?? [];
  const voices = new Map<ServerVoiceId, ServerVoice>();
  for (const language of languages.filter(listed => listed !== null)) {
    for (const voice of language.voices.filter(listed => listed !== null)) {
      if (!voices.has(voice.id)) {
        voices.set(
          voice.id,
          serverVoiceSchema.parse({
            serverId: voice.id,
            shortName: `${CLAUDE_VOICE_PREFIX}${voice.id}`,
            displayName: voice.display_name,
            locale: language.code,
            gender: genderOf(voice.gender ?? "")
          })
        );
      }
    }
  }
  return voices.size === 0 ? undefined : [...voices.values()];
}

/** Asks claude.ai for its voices; undefined when the session is no sign-in. */
export async function fetchClaudeVoices(session: BrowserSession) {
  const organization = await findChatOrganization(session);
  if (organization === undefined) {
    return undefined;
  }

  const body = await fetchSignedIn({
    url: appStartUrl(organization),
    session
  });
  const voices = body === undefined ? undefined : parseClaudeVoices(body);
  if (voices === undefined) {
    throw new Error("claude.ai gave no list of voices");
  }

  return voices;
}
