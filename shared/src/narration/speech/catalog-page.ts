// The Azure Speech language-support page, read for the voices Microsoft makes: the candidates Read Aloud may still
// speak in although its own voice list no longer names them.
import { z } from "zod";

import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";

import type { Voice } from "./types.ts";

/** The page that lists every Azure neural voice, with its gender. */
export const VOICE_CATALOG_URL =
  "https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=tts";

/** What fetching the page came back with. */
export const catalogPageSchema = z.object({
  status: z.number().int(),
  body: z.string()
});

export type CatalogPage = z.infer<typeof catalogPageSchema>;

export const VoiceGender = {
  FEMALE: "Female",
  MALE: "Male",
  NEUTRAL: "Neutral"
} as const;

/** `en-GB-SoniaNeural`, `zh-CN-guangxi-YunqiNeural`: a locale, an optional region, a name ending in `Neural`. */
const SHORT_NAME_PATTERN = /^[a-z]{2,3}-[A-Z0-9]{2,4}(?:-[a-z]+)?-[A-Za-z0-9]+Neural$/;

/** One voice as the page lists it. */
export const catalogEntrySchema = z.object({
  shortName: z.string().regex(SHORT_NAME_PATTERN),
  gender: z.enum([VoiceGender.FEMALE, VoiceGender.MALE, VoiceGender.NEUTRAL])
});

export type CatalogEntry = z.infer<typeof catalogEntrySchema>;

/** `<code>en-GB-SoniaNeural</code><sup>4</sup> (Female)`, `(Female, Child)`; the footnote and the age are optional. */
const ENTRY_PATTERN = /<code>([^<]+)<\/code>(?:<sup>[^<]*<\/sup>)?\s*\((\w+)(?:,[^)]*)?\)/g;
const LOCALE_SEGMENTS = 2;

/** The locale of a short name: its first two segments. */
function localeOf(shortName: string) {
  return shortName.split("-").slice(0, LOCALE_SEGMENTS).join("-");
}

/**
 * The voices the page lists, once each; text that only looks like an entry is left out.
 *
 * @param html - The page.
 * @returns Its voices.
 * @example
 *   parseCatalogPage("<code>en-GB-SoniaNeural</code> (Female)"); // [{ shortName: "en-GB-SoniaNeural", ... }]
 */
export function parseCatalogPage(html: string) {
  const voices = new Map<string, Voice>();
  for (const [, shortName, gender] of html.matchAll(ENTRY_PATTERN)) {
    const entry = catalogEntrySchema.safeParse({
      shortName,
      gender
    });
    if (entry.success && !voices.has(entry.data.shortName)) {
      voices.set(entry.data.shortName, {
        shortName: brand<VoiceName>(entry.data.shortName),
        locale: localeOf(entry.data.shortName),
        gender: entry.data.gender
      });
    }
  }
  return [...voices.values()];
}
