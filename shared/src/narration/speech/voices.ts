import { languageOf } from "@/shared/src/i18n/index.ts";
import type { VoiceName } from "@/shared/src/model.ts";

import { isMostlyNonLatin, languageOfScript, likelyLocale } from "./language.ts";
import { ANY_LANGUAGE } from "./types.ts";
import type { Voice } from "./types.ts";
import { voiceProvider } from "./voice-provider.ts";

function isFluent({ voice, language }: { voice: Voice; language: string }) {
  const spoken = languageOf(voice.locale);
  return spoken === ANY_LANGUAGE || spoken === language;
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
  if (!isMostlyNonLatin(text)) {
    return requested;
  }

  const available = (await voices()) ?? [];
  const provider = voiceProvider(requested);
  const language = languageOfScript({
    text,
    locales: available.filter(voice => voiceProvider(voice.shortName) === provider).map(({ locale }) => locale)
  });
  return language === undefined
    ? requested
    : pickVoice({
        voices: available,
        locale: language,
        preferredVoice: requested
      });
}
