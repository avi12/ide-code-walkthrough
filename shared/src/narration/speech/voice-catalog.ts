import { brand } from "@/shared/src/brand.ts";
import type { Brand } from "@/shared/src/brand.ts";
import { DEFAULT_LOCALE, getLocale, languageOf, translate } from "@/shared/src/i18n/index.ts";
import type { VoiceName } from "@/shared/src/model.ts";

import { ANY_LANGUAGE, DEFAULT_VOICE, DESCRIPTION_SEPARATOR, VoiceAccent, VoiceGender } from "./types.ts";
import type { Voice, VoiceListing } from "./types.ts";
import {
  ACCOUNT_VOICE,
  AccountState,
  PROVIDER_NAMES,
  SIGNED_OUT_STATES,
  voiceProvider,
  voiceProviderSchema
} from "./voice-provider.ts";
import type { VoiceProvider } from "./voice-provider.ts";

const LOCALE_SEPARATOR = "-";

/** One company's voices of one language: what is picked first, so that picking it can never change the company. */
export type VoiceGroupId = Brand<string, "VoiceGroupId">;

interface LanguageItem {
  readonly id: VoiceGroupId;
  readonly provider: VoiceProvider;
  readonly locale: string;
  /** The language alone: "English (United States)". */
  readonly label: string;
}

/** A company, and how its voices are picked. */
export interface CompanyItem {
  readonly provider: VoiceProvider;
  /** The company's own name: "Microsoft". */
  readonly label: string;
  readonly languages: readonly LanguageItem[];
  /** Its voices find the language out from the text, so they are one short list and no language is picked first. */
  readonly isAnyLanguage: boolean;
  readonly account: AccountState;
  /** What signing in to it brings, and at whose risk; undefined where nobody can, or somebody is. */
  readonly signInNote: string | undefined;
}

interface VoiceItem {
  readonly name: VoiceName;
  /** Who speaks and how it sounds; the company is said by what the voice is listed under. */
  readonly label: string;
}

/** The names of the languages, by the locale they are written in. */
const languageNames = new Map<string, Intl.DisplayNames>();
function namesIn(locale: string) {
  const names =
    languageNames.get(locale) ??
    new Intl.DisplayNames(locale, {
      type: "language",
      languageDisplay: "standard"
    });
  languageNames.set(locale, names);
  return names;
}

function sortedByLabel<Item extends { readonly label: string }>(items: readonly Item[]) {
  return items.toSorted((first, second) => {
    if (first.label === second.label) {
      return 0;
    }

    return first.label < second.label ? -1 : 1;
  });
}

/** "English (United States)" for `en-US`, in the listener's language. */
function languageLabel(locale: string) {
  if (locale === ANY_LANGUAGE) {
    return translate("voice_any_language");
  }

  try {
    const name = namesIn(getLocale()).of(locale);
    return name === undefined || name.trim() === "" ? locale : name;
  } catch (error) {
    if (error instanceof RangeError) {
      return locale;
    }

    throw error;
  }
}

/** The name part of a short name, without what stands in front of it and `Neural` behind, words split. */
export function personName(name: VoiceName) {
  const afterLastDash = name.slice(name.lastIndexOf(LOCALE_SEPARATOR) + 1);
  const withoutSuffix = afterLastDash.endsWith("Neural") ? afterLastDash.slice(0, -"Neural".length) : afterLastDash;
  return withoutSuffix.replace(/(?<=[a-z])(?=[A-Z])/g, " ");
}

function genderLabel({ gender }: Voice) {
  switch (gender) {
    case VoiceGender.FEMALE:
      return translate("voice_gender_female");
    case VoiceGender.MALE:
      return translate("voice_gender_male");
    default:
      return undefined;
  }
}

function accentLabel({ accent }: Voice) {
  switch (accent) {
    case VoiceAccent.BRITISH:
      return translate("voice_accent_british");
    case VoiceAccent.AMERICAN:
      return translate("voice_accent_american");
    default:
      return undefined;
  }
}

/** Who speaks and how it sounds: "Aria · Female", "Orbit · Male · Energetic · Deeper voice". */
function voiceItemLabel(voice: Voice) {
  return [voice.displayName ?? personName(voice.shortName), genderLabel(voice), voice.description, accentLabel(voice)]
    .filter(part => part !== undefined)
    .join(DESCRIPTION_SEPARATOR);
}

function signInNote({ provider, label, account }: Pick<CompanyItem, "provider" | "label" | "account">) {
  switch (account) {
    case AccountState.REQUIRED:
      return SIGNED_OUT_STATES[provider] === AccountState.OPTIONAL
        ? translate("voices_no_public_list_note", label)
        : translate("voices_sign_in_note", label);
    case AccountState.OPTIONAL:
      return translate("voices_optional_sign_in_note", label);
    default:
      return undefined;
  }
}

/** What the listener's account at a company is to its voices now. */
function accountState({
  provider,
  isSignedIn,
  hasVoices
}: {
  provider: VoiceProvider;
  isSignedIn: boolean;
  hasVoices: boolean;
}) {
  if (isSignedIn) {
    return AccountState.SIGNED_IN;
  }

  const signedOut = SIGNED_OUT_STATES[provider];
  // Its public list could not be had: only an account brings one then
  const isListMissing = signedOut === AccountState.OPTIONAL && !hasVoices;
  return isListMissing ? AccountState.REQUIRED : signedOut;
}

/** The voices, arranged to be picked by company, then by language, and then by name. */
export interface VoiceCatalog {
  /** Every company, also one whose voices could not be listed: it then has no languages. */
  readonly companies: readonly CompanyItem[];
  /** The languages of all the companies, in one list. */
  readonly languages: readonly LanguageItem[];
  voicesIn(group: VoiceGroupId): readonly VoiceItem[];
  /** The group `name` belongs to; undefined for a voice that is not listed. */
  groupOf(name: VoiceName): VoiceGroupId | undefined;
  /** The voice a company starts with: the default one if it is its own, the account's where it has one, otherwise its first in the listener's language. */
  firstVoiceOf(provider: VoiceProvider): VoiceName | undefined;
  /** What to save when only the company is picked: the voice it starts with, but for OpenAI the name that leaves the account's voice alone. */
  startingNameOf(provider: VoiceProvider): VoiceName | undefined;
  /** The voice heard for a saved `name`: itself or, once its company lists it no more, the one that company starts with. */
  voiceInUse(name: VoiceName): VoiceName;
}

function languageItem({ shortName, locale }: Voice) {
  const provider = voiceProvider(shortName);
  return {
    id: brand<VoiceGroupId>(`${provider}/${locale}`),
    provider,
    locale,
    label: languageLabel(locale)
  } satisfies LanguageItem;
}

export function createVoiceCatalog({ voices, signedIn }: VoiceListing) {
  const listed = voices.map(voice => ({
    voice,
    language: languageItem(voice)
  }));
  const languages = sortedByLabel([...new Map(listed.map(({ language }) => [language.id, language])).values()]);
  const companies = voiceProviderSchema.options.map(provider => {
    const own = languages.filter(language => language.provider === provider);
    const label = PROVIDER_NAMES[provider];
    const account = accountState({
      provider,
      isSignedIn: signedIn.includes(provider),
      hasVoices: own.length > 0
    });
    return {
      provider,
      label,
      languages: own,
      isAnyLanguage: own.some(language => language.locale === ANY_LANGUAGE),
      account,
      signInNote: signInNote({
        provider,
        label,
        account
      })
    } satisfies CompanyItem;
  });

  function voicesIn(group: VoiceGroupId) {
    const items = listed
      .filter(({ language }) => language.id === group)
      .map(
        ({ voice }) =>
          ({
            name: voice.shortName,
            label: voiceItemLabel(voice)
          }) satisfies VoiceItem
      );
    return sortedByLabel(items);
  }

  function groupOf(name: VoiceName) {
    return listed.find(({ voice }) => voice.shortName === name)?.language.id;
  }

  function firstVoiceOf(provider: VoiceProvider) {
    const isDefaultListed = voiceProvider(DEFAULT_VOICE) === provider && groupOf(DEFAULT_VOICE) !== undefined;
    if (isDefaultListed) {
      return DEFAULT_VOICE;
    }

    const accountVoice = voices.find(
      ({ shortName, isAccountVoice = false }) => isAccountVoice && voiceProvider(shortName) === provider
    );
    if (accountVoice !== undefined) {
      return accountVoice.shortName;
    }

    const own = languages.filter(item => item.provider === provider);
    function speaking(language: string) {
      return own.find(({ locale }) => languageOf(locale) === language);
    }
    const language = speaking(languageOf(getLocale())) ?? speaking(DEFAULT_LOCALE) ?? own[0];
    return language === undefined ? undefined : voicesIn(language.id)[0]?.name;
  }

  function startingNameOf(provider: VoiceProvider) {
    const first = firstVoiceOf(provider);
    const isAccountFollowed = first !== undefined && provider === voiceProvider(ACCOUNT_VOICE);
    return isAccountFollowed ? ACCOUNT_VOICE : first;
  }

  return {
    companies,
    languages,
    voicesIn,
    groupOf,
    firstVoiceOf,
    startingNameOf,
    // A company whose list could not be had offers no other voice, so the saved one stays
    voiceInUse: name => (groupOf(name) === undefined ? firstVoiceOf(voiceProvider(name)) : undefined) ?? name
  } satisfies VoiceCatalog;
}
