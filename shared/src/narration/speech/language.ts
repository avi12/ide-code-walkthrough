// What is known of a language comes from the runtime's own Unicode data (`Intl`), and which languages count comes from the
// voices there are: no list of languages is kept here
import { languageOf } from "@/shared/src/i18n/index.ts";

/**
 * The scripts behind the codes that stand for how a language mixes several (ISO 15924), which `\p{Script}` does not
 * take. Han alone is left to Chinese, so Japanese is told by its own two.
 */
const MIXED_SCRIPTS: Readonly<Record<string, readonly string[]>> = {
  Jpan: ["Hira", "Kana"],
  Kore: ["Hang"],
  Hans: ["Hani"],
  Hant: ["Hani"]
};
const LATIN = "Latn";
const LETTER = /\p{L}/u;
const LATIN_LETTER = /\p{Script=Latn}/u;

/** The locale with its likely script and region; undefined for text that is no locale. */
function likely(locale: string) {
  try {
    return new Intl.Locale(locale).maximize();
  } catch (error) {
    if (error instanceof RangeError) {
      return undefined;
    }

    throw error;
  }
}

/** A bare language means its main region: `fr` is `fr-FR` and `he` is `he-IL`. */
export function likelyLocale(locale: string) {
  const full = likely(locale);
  const isBareLanguage = full?.region !== undefined && full.language === locale.toLowerCase();
  return isBareLanguage ? `${full.language}-${full.region}` : locale;
}

function scriptsOf(locale: string) {
  const script = likely(locale)?.script;
  return script === undefined ? [] : (MIXED_SCRIPTS[script] ?? [script]);
}

function countMatching({ characters, pattern }: { characters: readonly string[]; pattern: RegExp }) {
  return characters.filter(character => pattern.test(character)).length;
}

/** Whether most letters are of another script than Latin, which too many languages share to guess one from. */
export function isMostlyNonLatin(text: string) {
  const letters = [...text].filter(character => LETTER.test(character));
  const latinLetters = countMatching({
    characters: letters,
    pattern: LATIN_LETTER
  });
  return letters.length - latinLetters > latinLetters;
}

/**
 * The language a non-Latin text is in, as far as its script tells: the script most of it is written in, out of those the
 * `locales` use, and that script's likeliest language, or else the first of the `locales` that uses it.
 */
export function languageOfScript({ text, locales }: { text: string; locales: readonly string[] }) {
  const characters = [...text];
  const spoken = new Map<
    string,
    {
      characters: number;
      readonly locale: string;
    }
  >();
  for (const script of new Set(locales.flatMap(scriptsOf))) {
    const count =
      script === LATIN
        ? 0
        : countMatching({
            characters,
            pattern: new RegExp(`\\p{Script=${script}}`, "u")
          });
    if (count > 0) {
      const likeliest = languageOf(likely(`und-${script}`)?.language ?? "");
      const locale =
        locales.find(candidate => languageOf(candidate) === likeliest) ??
        locales.find(candidate => scriptsOf(candidate).includes(script)) ??
        likeliest;
      const language = languageOf(locale);
      spoken.set(language, {
        characters: (spoken.get(language)?.characters ?? 0) + count,
        locale
      });
    }
  }
  const [best] = [...spoken].toSorted(([, first], [, second]) => second.characters - first.characters);
  return best?.[0];
}
