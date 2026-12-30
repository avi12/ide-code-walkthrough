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

/** Whether most letters are of another script than Latin, which too many languages share to guess one from. */
export function isMostlyNonLatin(text: string) {
  const letters = [...text].filter(character => LETTER.test(character));
  const latinLetters = letters.filter(character => LATIN_LETTER.test(character));
  return letters.length - latinLetters.length > latinLetters.length;
}

/**
 * The language a non-Latin text is in, as far as its script tells: the script most of it is written in, out of those the
 * `locales` use, and that script's likeliest language, or else the first of the `locales` that uses it.
 */
export function languageOfScript({ text, locales }: { text: string; locales: readonly string[] }) {
  const characters = [...text];
  /** How many characters are in the script of each language. */
  const counts = new Map<string, number>();
  const scripts = new Set(locales.flatMap(scriptsOf));
  scripts.delete(LATIN);
  for (const script of scripts) {
    const pattern = new RegExp(`\\p{Script=${script}}`, "u");
    const count = characters.filter(character => pattern.test(character)).length;
    if (count === 0) {
      continue;
    }

    const likeliest = languageOf(likely(`und-${script}`)?.language ?? "");
    const locale =
      locales.find(candidate => languageOf(candidate) === likeliest) ??
      locales.find(candidate => scriptsOf(candidate).includes(script)) ??
      likeliest;
    const language = languageOf(locale);
    counts.set(language, (counts.get(language) ?? 0) + count);
  }
  const [best] = [...counts].toSorted(([, first], [, second]) => second - first);
  return best?.[0];
}
