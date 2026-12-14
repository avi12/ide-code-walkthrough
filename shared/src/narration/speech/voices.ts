import { z } from "zod";

import { brand, fail, ok } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";

import type { Voice } from "./types.ts";

const LOCALE_SEPARATOR = "-";
const GENDER_SEPARATOR = " · ";

export interface LanguageItem {
  readonly locale: string;
  readonly label: string;
}

export interface VoiceItem {
  readonly name: VoiceName;
  readonly label: string;
}

const englishLanguageNames = new Intl.DisplayNames("en", {
  type: "language",
  languageDisplay: "standard"
});

function byLabel({ first, second }: { first: { label: string }; second: { label: string } }) {
  if (first.label === second.label) {
    return 0;
  }

  return first.label < second.label ? -1 : 1;
}

/** "English (United States)" for `en-US`. */
export function languageLabel(locale: string) {
  try {
    const name = englishLanguageNames.of(locale);
    return name === undefined || name.trim() === "" ? locale : name;
  } catch (error) {
    if (error instanceof RangeError) {
      return locale;
    }

    throw error;
  }
}

/** The name part of a short name, without the locale in front and `Neural` behind, words split. */
export function personName(name: VoiceName) {
  const afterLastDash = name.slice(name.lastIndexOf(LOCALE_SEPARATOR) + 1);
  const withoutSuffix = afterLastDash.endsWith("Neural") ? afterLastDash.slice(0, -"Neural".length) : afterLastDash;
  return withoutSuffix.replace(/(?<=[a-z])(?=[A-Z])/g, " ");
}

/** The voice's own name and its gender: "Andrew Multilingual · Male" for `en-US-AndrewMultilingualNeural`. */
export function voiceLabel(voice: Voice) {
  return `${personName(voice.shortName)}${GENDER_SEPARATOR}${voice.gender}`;
}

/** The service's voices, arranged to be picked by language and then by name. */
export interface VoiceCatalog {
  readonly languages: readonly LanguageItem[];
  voicesIn(locale: string): readonly VoiceItem[];
  /** The language `name` belongs to; undefined for a voice the service did not list. */
  localeOf(name: VoiceName): string | undefined;
}

export function createVoiceCatalog(voices: readonly Voice[]) {
  const locales = [...new Set(voices.map(voice => voice.locale))];
  const languages = locales
    .map(locale => ({
      locale,
      label: languageLabel(locale)
    }))
    .sort((first, second) =>
      byLabel({
        first,
        second
      })
    );
  return {
    languages,
    voicesIn: locale =>
      voices
        .filter(voice => voice.locale === locale)
        .map(voice => ({
          name: voice.shortName,
          label: voiceLabel(voice)
        }))
        .sort((first, second) =>
          byLabel({
            first,
            second
          })
        ),
    localeOf: name => voices.find(voice => voice.shortName === name)?.locale
  } satisfies VoiceCatalog;
}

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
  let best: (typeof counted)[number] | undefined;
  for (const entry of counted) {
    const isLeader = best === undefined || entry.letters > best.letters;
    if (isLeader) {
      best = entry;
    }
  }

  if (best === undefined) {
    return undefined;
  }

  const isMostLetters = best.letters > latinLetters;
  return (isMostLetters ? best.language : undefined) satisfies ScriptLanguage | undefined;
}

function languageOf(locale: string) {
  return (locale.split(LOCALE_SEPARATOR)[0] ?? locale).toLowerCase();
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
 * locale first, then the preferred voice's gender.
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
  const isPreferredFluent = preferred !== undefined && languageOf(preferred.locale) === language;
  if (isPreferredFluent) {
    return preferredVoice;
  }

  const fluentVoices = voices.filter(voice => languageOf(voice.locale) === language);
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

/** One entry of the service's voice list; an entry without a name or a locale is skipped. */
const listedVoiceSchema = z.object({
  ShortName: z.string(),
  Locale: z.string(),
  Gender: z.string().catch("")
});

const voiceListSchema = z.array(z.unknown());

function toVoices(entry: unknown) {
  const listed = listedVoiceSchema.safeParse(entry);
  if (!listed.success) {
    return [];
  }

  const { ShortName: shortName, Locale: locale, Gender: gender } = listed.data;
  return [
    {
      shortName: brand<VoiceName>(shortName),
      locale,
      gender
    } satisfies Voice
  ];
}

export function parseVoiceList(body: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Unreadable voice list");
  }

  const list = voiceListSchema.safeParse(parsed);
  if (!list.success) {
    return fail("The voice list is not an array");
  }

  return ok(list.data.flatMap(toVoices));
}
