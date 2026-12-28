import { z } from "zod";

import { parseJson } from "@/shared/src/agent/tools/json.ts";
import { fail, ok } from "@/shared/src/brand.ts";
import { voiceNameSchema } from "@/shared/src/model.ts";
import type { VoiceName } from "@/shared/src/model.ts";

import { ANY_LANGUAGE, voiceGenderSchema } from "./types.ts";
import type { Voice } from "./types.ts";
import { voiceProvider } from "./voice-provider.ts";

const LOCALE_SEPARATOR = "-";

interface ScriptLanguage {
  readonly code: string;
  readonly likelyRegion: string;
  readonly scripts: readonly RegExp[];
}

/**
 * The scripts that name their language outright, each with that language's ISO 639-1 code (what a voice's locale
 * starts with) and its most likely region. Latin is shared by too many languages to guess from.
 */
const SCRIPT_LANGUAGES: readonly ScriptLanguage[] = [
  {
    code: "ja",
    likelyRegion: "JP",
    scripts: [/\p{Script=Hiragana}/u, /\p{Script=Katakana}/u]
  },
  {
    code: "he",
    likelyRegion: "IL",
    scripts: [/\p{Script=Hebrew}/u]
  },
  {
    code: "ar",
    likelyRegion: "EG",
    scripts: [/\p{Script=Arabic}/u]
  },
  {
    code: "ru",
    likelyRegion: "RU",
    scripts: [/\p{Script=Cyrillic}/u]
  },
  {
    code: "el",
    likelyRegion: "GR",
    scripts: [/\p{Script=Greek}/u]
  },
  {
    code: "ko",
    likelyRegion: "KR",
    scripts: [/\p{Script=Hangul}/u]
  },
  {
    code: "zh",
    likelyRegion: "CN",
    scripts: [/\p{Script=Han}/u]
  },
  {
    code: "th",
    likelyRegion: "TH",
    scripts: [/\p{Script=Thai}/u]
  },
  {
    code: "hi",
    likelyRegion: "IN",
    scripts: [/\p{Script=Devanagari}/u]
  },
  {
    code: "hy",
    likelyRegion: "AM",
    scripts: [/\p{Script=Armenian}/u]
  },
  {
    code: "ka",
    likelyRegion: "GE",
    scripts: [/\p{Script=Georgian}/u]
  }
];

const LATIN_LIKELY_REGIONS: Readonly<Record<string, string>> = {
  en: "US",
  fr: "FR",
  de: "DE",
  es: "ES",
  it: "IT",
  pt: "BR",
  nl: "NL",
  pl: "PL",
  tr: "TR",
  sv: "SE",
  fi: "FI"
};

const LANGUAGE_TAG = /^[a-z]{2,3}(?:-[a-z\d]{2,8})*$/i;
const LATIN_LETTER = /\p{Script=Latin}/u;

function countMatching({ characters, patterns }: { characters: readonly string[]; patterns: readonly RegExp[] }) {
  return characters.filter(character => patterns.some(pattern => pattern.test(character))).length;
}

/** The language whose script most letters are written in, or undefined when Latin (or nothing) wins. */
export function detectScriptLanguage(text: string) {
  const characters = [...text];
  const latinLetters = countMatching({
    characters,
    patterns: [LATIN_LETTER]
  });
  const counted = SCRIPT_LANGUAGES.map(language => ({
    language,
    letters: countMatching({
      characters,
      patterns: language.scripts
    })
  }));
  const [best] = counted.toSorted((first, second) => second.letters - first.letters);
  const isMostLetters = best !== undefined && best.letters > latinLetters;
  return (isMostLetters ? best.language : undefined) satisfies ScriptLanguage | undefined;
}

function languageOf(locale: string) {
  return (locale.split(LOCALE_SEPARATOR)[0] ?? locale).toLowerCase();
}

function isFluent({ voice, language }: { voice: Voice; language: string }) {
  const spoken = languageOf(voice.locale);
  return spoken === ANY_LANGUAGE || spoken === language;
}

/** A bare language means its main region, e.g. `fr` is `fr-FR` and `he` is `he-IL`. */
function likelyLocale(locale: string) {
  const isBareLanguage = LANGUAGE_TAG.test(locale) && !locale.includes(LOCALE_SEPARATOR);
  if (!isBareLanguage) {
    return locale;
  }

  const language = locale.toLowerCase();
  const region =
    SCRIPT_LANGUAGES.find(candidate => candidate.code === language)?.likelyRegion ?? LATIN_LIKELY_REGIONS[language];
  return region === undefined ? language : `${language}${LOCALE_SEPARATOR}${region}`;
}

/**
 * Keeps the preferred voice when it already speaks the language, otherwise the closest voice that does: the exact
 * locale first, then the preferred voice's gender. Always one of the same company's, so a text never goes to a company
 * the listener did not pick.
 */
export function pickVoice({
  voices,
  locale,
  preferredVoice
}: {
  voices: readonly Voice[];
  locale: string;
  preferredVoice: VoiceName;
}) {
  const language = languageOf(locale);
  const exactLocale = likelyLocale(locale).toLowerCase();
  const preferred = voices.find(voice => voice.shortName === preferredVoice);
  const isPreferredFluent =
    preferred !== undefined &&
    isFluent({
      voice: preferred,
      language
    });
  if (isPreferredFluent) {
    return preferredVoice;
  }

  const provider = voiceProvider(preferredVoice);
  const fluentVoices = voices.filter(
    voice =>
      voiceProvider(voice.shortName) === provider &&
      isFluent({
        voice,
        language
      })
  );
  function isExactLocale(voice: Voice) {
    return voice.locale.toLowerCase() === exactLocale;
  }
  function isSameGender(voice: Voice) {
    return voice.gender === preferred?.gender;
  }
  const bestVoice =
    fluentVoices.find(voice => isExactLocale(voice) && isSameGender(voice)) ??
    fluentVoices.find(isExactLocale) ??
    fluentVoices.find(isSameGender) ??
    fluentVoices[0];
  return (bestVoice?.shortName ?? preferredVoice) satisfies VoiceName;
}

/**
 * The voice for `text`: the requested one, unless the text is in a non-Latin script that voice does not speak.
 * `voices` is asked only then, so Latin text never waits on the voice list; undefined keeps the requested voice.
 */
export async function voiceFor({
  text,
  requested,
  voices
}: {
  text: string;
  requested: VoiceName;
  voices: () => Promise<readonly Voice[] | undefined>;
}) {
  const language = detectScriptLanguage(text);
  if (language === undefined) {
    return requested;
  }

  const available = await voices();
  if (available === undefined) {
    return requested;
  }

  return pickVoice({
    voices: available,
    locale: language.code,
    preferredVoice: requested
  });
}

/** As Google puts its own descriptions together: "Positive · Confident". */
const DESCRIPTION_SEPARATOR = " · ";

/** One entry of Microsoft's voice list, under the field names it documents. */
const listedVoiceSchema = z
  .object({
    ShortName: voiceNameSchema,
    Locale: z.string(),
    Gender: voiceGenderSchema.optional().catch(undefined),
    VoiceTag: z
      .object({ VoicePersonalities: z.array(z.string().trim().min(1)).min(1) })
      .optional()
      .catch(undefined)
  })
  .transform(
    listed =>
      ({
        shortName: listed.ShortName,
        locale: listed.Locale,
        gender: listed.Gender,
        description: listed.VoiceTag?.VoicePersonalities.join(DESCRIPTION_SEPARATOR)
      }) satisfies Voice
  );

/** An entry without a name or a locale is skipped. */
const voiceListSchema = z
  .array(listedVoiceSchema.nullable().catch(null))
  .transform(entries => entries.filter(entry => entry !== null));

export function parseVoiceList(body: string) {
  const list = voiceListSchema.safeParse(parseJson(body));
  return list.success ? ok(list.data) : fail("The voice list is not an array");
}
