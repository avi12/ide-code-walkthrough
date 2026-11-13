import { createVoiceCatalog } from "@ide-code-walkthrough/shared";
import type { Voice, VoiceName } from "@ide-code-walkthrough/shared";

const CURRENT_MARK = "current";

export interface LanguageChoice {
  readonly label: string;
  readonly locale: string;
  readonly description?: string;
}

export interface VoiceChoice {
  readonly label: string;
  readonly voice: VoiceName;
  readonly description?: string;
}

/** The two lists the voice picker shows: languages first (the current voice's on top), then that language's voices. */
export interface VoiceChoices {
  languages(current: VoiceName): readonly LanguageChoice[];
  voicesIn(locale: string, current: VoiceName): readonly VoiceChoice[];
  localeOf(voice: VoiceName): string | undefined;
}

export function voiceChoices(voices: readonly Voice[]) {
  const catalog = createVoiceCatalog(voices);
  function localeOf(voice: VoiceName) {
    return catalog.localeOf(voice);
  }
  return {
    localeOf,
    languages(current) {
      const currentLocale = localeOf(current);
      const items = catalog.languages.map(
        language =>
          (language.locale === currentLocale
            ? {
                label: language.label,
                locale: language.locale,
                description: CURRENT_MARK
              }
            : {
                label: language.label,
                locale: language.locale
              }) satisfies LanguageChoice
      );
      return [
        ...items.filter(item => item.locale === currentLocale),
        ...items.filter(item => item.locale !== currentLocale)
      ];
    },
    voicesIn: (locale, current) =>
      catalog.voicesIn(locale).map(
        item =>
          (item.name === current
            ? {
                label: item.label,
                voice: item.name,
                description: `${CURRENT_MARK} · ${item.name}`
              }
            : {
                label: item.label,
                voice: item.name,
                description: item.name
              }) satisfies VoiceChoice
      )
  } satisfies VoiceChoices;
}
