import { AccountState, createVoiceCatalog, voiceProvider } from "@ide-code-walkthrough/shared";
import type { CompanyItem, VoiceListing, VoiceName } from "@ide-code-walkthrough/shared";
import { translate } from "@ide-code-walkthrough/shared/i18n";

/** One list the extension shows, and what it says above it. */
export interface PickerStep {
  readonly prompt: string;
  /** The `value` of the option selected when the list opens. */
  readonly current: string | null;
  /** Whether a box to narrow the list stands above it. */
  readonly isFilterable: boolean;
  readonly options: readonly PickerOption[];
}

export interface PickerOption {
  readonly value: string;
  readonly label: string;
  /** Shown behind the label. */
  readonly detail: string;
  /** False for one that is only shown: `detail` says why it can't be picked. */
  readonly isAvailable: boolean;
  /** The list that follows it; null when picking it is the answer. */
  readonly next: PickerStep | null;
}

/** Why a company has no voices to pick. */
function missingReason({ account, label }: CompanyItem) {
  return translate(account === AccountState.REQUIRED ? "voices_signed_out" : "voices_unavailable", label);
}

/**
 * The narration voices as the lists to pick one by: the company, its language, then its voices.
 *
 * @param options - The voices there are, and the one in use.
 * @returns The first list, each option holding the one that follows it.
 */
export function voicePicker({ listing, current: inUse }: { listing: VoiceListing; current: VoiceName }) {
  const catalog = createVoiceCatalog(listing);
  const providerInUse = voiceProvider(inUse);

  function voiceStep({ languages, current }: { languages: CompanyItem["languages"]; current: VoiceName | null }) {
    return {
      prompt: translate("vs_voice_prompt"),
      current,
      isFilterable: true,
      options: languages.flatMap(language =>
        catalog.voicesIn(language.id).map(
          ({ name, label }) =>
            ({
              value: name,
              label,
              detail: languages.length > 1 ? language.label : "",
              isAvailable: true,
              next: null
            }) satisfies PickerOption
        )
      )
    } satisfies PickerStep;
  }

  /** What follows a company: its languages when there is one to choose, otherwise its voices at once. */
  function companyStep({ provider, languages, isAnyLanguage }: CompanyItem) {
    const current = provider === providerInUse ? catalog.voiceInUse(inUse) : (catalog.firstVoiceOf(provider) ?? null);
    const hasLanguageChoice = !isAnyLanguage && languages.length > 1;
    if (!hasLanguageChoice) {
      return voiceStep({
        languages,
        current
      });
    }

    return {
      prompt: translate("voice_language_placeholder"),
      current: current === null ? null : (catalog.groupOf(current) ?? null),
      isFilterable: true,
      options: languages.map(language => ({
        value: language.id,
        label: language.label,
        detail: "",
        isAvailable: true,
        next: voiceStep({
          languages: [language],
          current
        })
      }))
    } satisfies PickerStep;
  }

  return {
    prompt: translate("jb_voice_provider"),
    current: providerInUse,
    isFilterable: false,
    options: catalog.companies.map(company => {
      const isAvailable = company.languages.length > 0;
      return {
        value: company.provider,
        label: company.label,
        detail: isAvailable ? "" : missingReason(company),
        isAvailable,
        next: isAvailable ? companyStep(company) : null
      } satisfies PickerOption;
    })
  } satisfies PickerStep;
}
