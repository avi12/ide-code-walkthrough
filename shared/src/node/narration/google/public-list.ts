// The voices Gemini's page names to anybody: one of its public scripts carries a short list of them, with the ids the
// speech service knows. Google lists more to an account (`voice-list.ts`)
import { z } from "zod";

import { parseJson } from "@/shared/src/agent/tools/json.ts";
import { ANY_LANGUAGE } from "@/shared/src/narration/speech/types.ts";
import { VOICE_PREFIXES } from "@/shared/src/narration/speech/voice-provider.ts";
import { download } from "@/shared/src/node/download.ts";
import {
  listOf,
  serverVoiceIdSchema,
  serverVoiceSchema
} from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import type { ServerVoice } from "@/shared/src/node/narration/voice-lists/server-voice.ts";

import { fetchGeminiPage } from "./gemini-page.ts";
import type { FetchPage } from "./gemini-page.ts";

/** The script the page starts with. The same address with another module's name gives that module. */
const FIRST_SCRIPT = /<script[^>]*\bsrc="(?<address>https:\/\/gemini\.gstatic\.com\/_\/[^"]+\/m=_b\b[^"]*)"/u;
const FIRST_MODULE = "/m=_b";
/** The module of Gemini Live's own page, where the list is. */
const LIVE_MODULE = "/m=hhkX1d";
/** With everything a module needs it is eight times the size of the module alone. */
const WITH_DEPENDENCIES = "/d=1/";
const ALONE = "/d=0/";
const MAX_SCRIPT_BYTES = 8_000_000;
/** Its lines break after any comma. */
const LISTED_VOICE = /\{name:(?<id>"[^"]*"),\s*label:(?<name>"[^"]*"),\s*description:(?<description>"[^"]*")\}/gu;

const publicVoicesSchema = listOf(
  z.object({
    id: serverVoiceIdSchema,
    name: z.string().trim().min(1),
    description: z.string().trim().min(1)
  })
);

/** The seam tests fake: a public script as text. */
type FetchScript = (url: string) => Promise<string>;

async function fetchScript(url: string) {
  const bytes = await download({
    url,
    limit: MAX_SCRIPT_BYTES
  });
  return bytes.toString("utf8");
}

/** The voices in the script's own words for them. */
export function readPublicList(script: string) {
  const entries = [...script.matchAll(LISTED_VOICE)].map(({ groups = {} }) =>
    Object.fromEntries(Object.entries(groups).map(([key, quoted]) => [key, parseJson(quoted)]))
  );
  return publicVoicesSchema.parse(entries).map(
    ({ id, name, description }) =>
      serverVoiceSchema.parse({
        serverId: id,
        shortName: `${VOICE_PREFIXES.google}${name}`,
        locale: ANY_LANGUAGE,
        description
      }) satisfies ServerVoice
  );
}

/** Reads the voices anybody may see; undefined when Gemini's page has no such list. */
export async function readPublicVoices({
  fetchPage = fetchGeminiPage,
  fetchModule = fetchScript
}: {
  fetchPage?: FetchPage;
  fetchModule?: FetchScript;
} = {}) {
  const { address } = FIRST_SCRIPT.exec((await fetchPage()) ?? "")?.groups ?? {};
  if (address === undefined) {
    return undefined;
  }

  const voices = readPublicList(
    await fetchModule(
      address.replaceAll("&amp;", "&").replace(WITH_DEPENDENCIES, ALONE).replace(FIRST_MODULE, LIVE_MODULE)
    )
  );
  return voices.length > 0 ? voices : undefined;
}
