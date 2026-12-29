import { translate } from "@/shared/src/i18n/index.ts";
import { createVoiceCatalog, needsSignIn, PROVIDER_NAMES, voiceProvider } from "@/shared/src/index.ts";
import type { VoiceGroupId, VoiceListing, VoiceName, VoiceProvider } from "@/shared/src/index.ts";

/** A row of one of the picker's lists; the description, dimmed behind the label, marks the one in use. */
interface Choice {
  readonly label: string;
  readonly description?: string;
}

export interface ProviderChoice extends Choice {
  readonly provider: VoiceProvider;
}

export interface LanguageChoice extends Choice {
  readonly group: VoiceGroupId;
}

export interface VoiceChoice extends Choice {
  readonly voice: VoiceName;
}

/** The lists the voice picker shows one after another: the companies, one company's languages, one language's voices. */
export function voiceChoices({ listing, current: saved }: { listing: VoiceListing; current: VoiceName }) {
  const catalog = createVoiceCatalog(listing);
  const current = catalog.voiceInUse(saved);
  const currentGroup = catalog.groupOf(current);

  function marked(isCurrent: boolean) {
    return isCurrent ? { description: translate("voice_in_use") } : {};
  }

  return {
    providers: () =>
      catalog.companies.map(({ provider, label }) => {
        const isSignInNeeded = listing.unavailable.includes(provider) && needsSignIn(provider);
        return {
          label,
          provider,
          ...(isSignInNeeded
            ? { description: translate("voices_signed_out", PROVIDER_NAMES[provider]) }
            : marked(provider === voiceProvider(current)))
        } satisfies ProviderChoice;
      }),
    /** The language in use on top. */
    languages(provider: VoiceProvider) {
      const items = catalog.languages
        .filter(language => language.provider === provider)
        .map(
          ({ id, label }) =>
            ({
              label,
              group: id,
              ...marked(id === currentGroup)
            }) satisfies LanguageChoice
        );
      return [
        ...items.filter(item => item.group === currentGroup),
        ...items.filter(item => item.group !== currentGroup)
      ];
    },
    voicesIn: (group: VoiceGroupId) =>
      catalog.voicesIn(group).map(
        ({ label, name }) =>
          ({
            label,
            voice: name,
            ...marked(name === current)
          }) satisfies VoiceChoice
      )
  };
}
