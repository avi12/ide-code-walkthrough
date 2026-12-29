// The voices Google itself lists for Gemini (`GetAvailableVoices`), asked for over HTTPS as Gemini's own page does: it
// answers only a signed-in listener, and the call repeats what that page was told

import { z } from "zod";

import { parseJson } from "@/shared/src/agent/tools/json.ts";
import { DEFAULT_LOCALE } from "@/shared/src/i18n/index.ts";
import { ANY_LANGUAGE, DESCRIPTION_SEPARATOR } from "@/shared/src/narration/speech/types.ts";
import { VOICE_PREFIXES, VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { createSiteSession } from "@/shared/src/node/narration/site-session.ts";
import type { SiteRequest, SiteSession } from "@/shared/src/node/narration/site-session.ts";
import {
  genderOf,
  serverVoiceIdSchema,
  serverVoiceSchema
} from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import type { ServerVoice, ServerVoiceId } from "@/shared/src/node/narration/voice-lists/server-voice.ts";

const GEMINI_ORIGIN = "https://gemini.google.com";
/** Google's sign-in goes on to it once somebody is signed in. */
export const GEMINI_URL = `${GEMINI_ORIGIN}/app`;
export const GOOGLE_SIGN_IN_URL = `https://accounts.google.com/ServiceLogin?${new URLSearchParams({ continue: GEMINI_URL })}`;
/** The English whose list names a voice's accent. */
const AMERICAN_ENGLISH = "en-US";
const LIST_CALL = "ehqUIc";
const ANSWER_ROW = "wrb.fr";
const PAGE_PATH = "/app";
const CALL_PATH = "/_/BardChatUi/data/batchexecute";

/** What Gemini's page tells its own script, which a call has to repeat. */
const PageValue = {
  /** Proves that a call comes from the signed-in page; only such a page has it. */
  TOKEN: "SNlM0e",
  BUILD: "cfb2h",
  SESSION: "FdrFJe"
} as const;
type PageValue = (typeof PageValue)[keyof typeof PageValue];

/** The one sign-in of this process. Google's voices speak for anybody, and only their list needs it. */
export const googleSession = createSiteSession({
  provider: VoiceProvider.GOOGLE,
  origin: GEMINI_ORIGIN
});

/** `[id, language, name, description, samples, gender, closing line, ...]` */
const listedVoiceSchema = z.tuple(
  [serverVoiceIdSchema, z.string(), z.string().trim().min(1), z.string(), z.array(z.string()), z.string()],
  z.json()
);
const answerSchema = z.tuple([z.array(listedVoiceSchema.nullable().catch(null))], z.json());
const answerLineSchema = z.tuple(
  [z.tuple([z.literal(ANSWER_ROW), z.literal(LIST_CALL), z.string()], z.json())],
  z.json()
);

/** The voices in one list's answer; one of another shape is left out. */
function parseList(line: string) {
  const row = answerLineSchema.safeParse(parseJson(line)).data?.[0];
  const answer = row === undefined ? undefined : answerSchema.safeParse(parseJson(row[2])).data;
  return answer?.[0].filter(voice => voice !== null) ?? [];
}

/**
 * What to ask for: every voice, described in the listener's language. Without `true` Google leaves out the two voices its
 * own picker does. It names an accent only in its answer for American English, which is asked for beside the plain one.
 */
export function listsFor(locale: string) {
  const languages = locale === DEFAULT_LOCALE ? [DEFAULT_LOCALE, AMERICAN_ENGLISH] : [locale];
  return languages.map(language => [language, true] as const);
}

/** "Serene · Higher voice" and "British Accent · Higher voice" as one: "Serene · Higher voice · British Accent". */
function joinDescriptions(descriptions: readonly (string | undefined)[]) {
  const parts = descriptions.flatMap(description => description?.split(DESCRIPTION_SEPARATOR) ?? []);
  return [...new Set(parts.map(part => part.trim()).filter(Boolean))].join(DESCRIPTION_SEPARATOR) || undefined;
}

/** One list out of the answers to `listsFor`; undefined when one is missing, since half of it would mislead. */
export function mergeLists(answers: readonly string[]) {
  const lists = answers.map(parseList);
  const isIncomplete = lists.length === 0 || lists.some(list => list.length === 0);
  if (isIncomplete) {
    return undefined;
  }

  const voices = new Map<ServerVoiceId, ServerVoice>();
  for (const [serverId, , name, description, , gender] of lists.flat()) {
    voices.set(
      serverId,
      serverVoiceSchema.parse({
        serverId,
        shortName: `${VOICE_PREFIXES.google}${name}`,
        // Each reads whatever language the text is in; the language of a list is only the one that was asked for
        locale: ANY_LANGUAGE,
        gender: genderOf(gender),
        description: joinDescriptions([voices.get(serverId)?.description, description])
      })
    );
  }
  return [...voices.values()];
}

function pageValue({ html, name }: { html: string; name: PageValue }) {
  const quoted = new RegExp(`"${name}":("[^"]*")`, "u").exec(html)?.[1] ?? "";
  return z.string().safeParse(parseJson(quoted)).data ?? "";
}

/** The answer's own line out of the lines around it; empty when it is not there. */
function answerLine(body: string) {
  return body.split("\n").find(line => line.startsWith(`[["${ANSWER_ROW}","${LIST_CALL}"`)) ?? "";
}

/** Asks Google for its voices; undefined when nobody is signed in. */
export async function readGoogleVoices({ session = googleSession, locale }: { session?: SiteSession; locale: string }) {
  async function ask(request: SiteRequest) {
    const response = await session.request(request);
    if (response?.ok === false) {
      throw new Error(`Gemini answered with status ${response.status}`);
    }

    return response?.text();
  }

  const html = await ask({ path: PAGE_PATH });
  const token =
    html === undefined
      ? ""
      : pageValue({
          html,
          name: PageValue.TOKEN
        });
  if (html === undefined || token === "") {
    return undefined;
  }

  const query = new URLSearchParams({
    rpcids: LIST_CALL,
    "source-path": PAGE_PATH,
    bl: pageValue({
      html,
      name: PageValue.BUILD
    }),
    "f.sid": pageValue({
      html,
      name: PageValue.SESSION
    }),
    rt: "c"
  });
  const answers = await Promise.all(
    listsFor(locale).map(async list => {
      const call = JSON.stringify([[[LIST_CALL, JSON.stringify(list), null, "generic"]]]);
      const body = await ask({
        path: `${CALL_PATH}?${query}`,
        method: "POST",
        body: new URLSearchParams({
          "f.req": call,
          at: token
        })
      });
      return answerLine(body ?? "");
    })
  );
  const voices = mergeLists(answers);
  if (voices === undefined) {
    throw new Error("Gemini gave no list of voices");
  }

  return voices;
}
