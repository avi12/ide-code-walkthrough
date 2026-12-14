import { z } from "zod";

/** The locales the catalog is translated into; the first is the default every other falls back to. */
export const LOCALES = ["en", "he", "fr"] as const;

const localeSchema = z.enum(LOCALES);
export type SupportedLocale = z.infer<typeof localeSchema>;

export const DEFAULT_LOCALE: SupportedLocale = "en";

const RTL_LANGUAGES: ReadonlySet<string> = new Set(["he", "ar", "fa", "ur"]);

function languageOf(locale: string) {
  return locale.split(/[-_]/u)[0]?.toLowerCase() ?? "";
}

const catalogLocaleSchema = localeSchema.catch(DEFAULT_LOCALE);

/** The catalog locale an IDE's locale uses: `he_IL` and `he-IL` become `he`, an unknown one becomes the default. */
export function resolveLocale(ideLocale: string | undefined) {
  return catalogLocaleSchema.parse(languageOf(ideLocale ?? ""));
}

export type TextDirection = ReturnType<typeof directionOf>;

/** Whether the locale's text runs right to left, for the page's `dir` attribute. */
export function directionOf(locale: string) {
  return RTL_LANGUAGES.has(languageOf(locale)) ? "rtl" : "ltr";
}
