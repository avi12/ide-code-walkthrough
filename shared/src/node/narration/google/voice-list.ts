// The voices Google itself lists for Gemini (`GetAvailableVoices`), asked for on Gemini's own page: it answers only a
// signed-in one. What the call has to carry is read from the page and stays in it; only the lists leave
import { setTimeout as sleep } from "node:timers/promises";

import { z } from "zod";

import { parseJson } from "@/shared/src/agent/tools/json.ts";
import { DEFAULT_LOCALE } from "@/shared/src/i18n/index.ts";
import {
  ANY_LANGUAGE,
  DESCRIPTION_SEPARATOR,
  voiceGenderSchema,
  voiceSchema
} from "@/shared/src/narration/speech/types.ts";
import { GOOGLE_VOICE_PREFIX } from "@/shared/src/narration/speech/voice-provider.ts";
import type { Devtools } from "@/shared/src/node/copilot/page/devtools.ts";
import { openTab } from "@/shared/src/node/copilot/page/tab.ts";

const GEMINI_HOST = "gemini.google.com";
const GEMINI_URL = `https://${GEMINI_HOST}/app`;
export const GOOGLE_SIGN_IN_URL = `https://accounts.google.com/ServiceLogin?${new URLSearchParams({ continue: GEMINI_URL })}`;
/** The English whose list names a voice's accent. */
const AMERICAN_ENGLISH = "en-US";
const LIST_CALL = "ehqUIc";
const ANSWER_ROW = "wrb.fr";
const SIGNED_OUT = "signedOut";
const READ_TIMEOUT_MS = 45_000;
const STEP_MS = 500;

/** Runs in the page: each list's own line of the answer, `SIGNED_OUT`, or nothing until the page is Gemini's. */
function listScript(lists: ReturnType<typeof listsFor>) {
  return `(async () => {
    if (location.host !== "${GEMINI_HOST}") return;
    const html = await (await fetch("/app", { cache: "no-store" })).text();
    const valueOf = name => JSON.parse(html.match(new RegExp('"' + name + '":("[^"]*")'))?.[1] ?? '""');
    const at = valueOf("SNlM0e");
    if (!at) return "${SIGNED_OUT}";
    const query = new URLSearchParams({
      rpcids: "${LIST_CALL}", "source-path": "/app", bl: valueOf("cfb2h"), "f.sid": valueOf("FdrFJe"), rt: "c"
    });
    return Promise.all(${JSON.stringify(lists)}.map(async list => {
      const call = JSON.stringify([[["${LIST_CALL}", JSON.stringify(list), null, "generic"]]]);
      const response = await fetch("/_/BardChatUi/data/batchexecute?" + query, {
        method: "POST", body: new URLSearchParams({ "f.req": call, at })
      });
      const lines = (await response.text()).split("\\n");
      return lines.find(line => line.startsWith('[["${ANSWER_ROW}","${LIST_CALL}"')) ?? "";
    }));
  })()`;
}

const pageAnswerSchema = z.union([z.literal(SIGNED_OUT), z.array(z.string())]);

/** What the speech service calls a voice; for one it does not know it quietly reads in a voice of its own choosing. */
const googleServerIdSchema = z
  .string()
  .regex(/^[\w-]{1,64}$/)
  .brand<"GoogleServerId">();
export type GoogleServerId = z.infer<typeof googleServerIdSchema>;

/** A voice of Google's as it is kept: with what to ask the speech service for. */
export const googleVoiceSchema = voiceSchema.extend({ serverId: googleServerIdSchema });
export type GoogleVoice = z.infer<typeof googleVoiceSchema>;

/** `[id, language, name, description, samples, gender, closing line, ...]` */
const listedVoiceSchema = z.tuple(
  [googleServerIdSchema, z.string(), z.string().trim().min(1), z.string(), z.array(z.string()), z.string()],
  z.json()
);
const answerSchema = z.tuple([z.array(listedVoiceSchema.nullable().catch(null))], z.json());
const answerLineSchema = z.tuple(
  [z.tuple([z.literal(ANSWER_ROW), z.literal(LIST_CALL), z.string()], z.json())],
  z.json()
);

function genderOf(text: string) {
  return voiceGenderSchema.safeParse(text.charAt(0).toUpperCase() + text.slice(1)).data;
}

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

  const voices = new Map<GoogleServerId, GoogleVoice>();
  for (const [serverId, , name, description, , gender] of lists.flat()) {
    voices.set(
      serverId,
      googleVoiceSchema.parse({
        serverId,
        shortName: `${GOOGLE_VOICE_PREFIX}${name}`,
        // Each reads whatever language the text is in; the language of a list is only the one that was asked for
        locale: ANY_LANGUAGE,
        gender: genderOf(gender),
        description: joinDescriptions([voices.get(serverId)?.description, description])
      })
    );
  }
  return [...voices.values()];
}

/** Asks Google for its voices; undefined when nobody is signed in. */
export async function readGoogleVoices({ devtools, locale }: { devtools: Devtools; locale: string }) {
  const tab = await openTab({
    devtools,
    url: GEMINI_URL
  });
  const script = listScript(listsFor(locale));
  const deadline = Date.now() + READ_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(STEP_MS);
    // A page still on its way somewhere drops the script, which is then run again
    const { data: answers } = pageAnswerSchema.safeParse(await tab.evaluate(script).catch(() => {}));
    if (answers === SIGNED_OUT) {
      return undefined;
    }

    const voices = mergeLists(answers ?? []);
    if (voices !== undefined) {
      return voices;
    }
  }

  throw new Error("Gemini's page gave no list of voices");
}
