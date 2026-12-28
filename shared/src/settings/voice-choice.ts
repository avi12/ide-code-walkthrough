import { createVoiceCatalog, PROVIDER_NAMES } from "@/shared/src/index.ts";
import type { VoiceGroupId, VoiceListing, VoiceName } from "@/shared/src/index.ts";

const CURRENT_MARK = "current";
const DESCRIPTION_SEPARATOR = " · ";

export interface LanguageChoice {
  readonly label: string;
  readonly group: VoiceGroupId;
  /** Whose voices they are, dimmed behind the language: "Google", "current · Microsoft". */
  readonly description: string;
  /** What the list of its voices is titled by: "English (United States) · Microsoft". */
  readonly heading: string;
}

export interface VoiceChoice {
  readonly label: string;
  readonly voice: VoiceName;
  readonly description?: string;
}

/** The two lists the voice picker shows: languages first (the current voice's on top), then that language's voices. */
export interface VoiceChoices {
  languages(current: VoiceName): readonly LanguageChoice[];
  voicesIn(group: VoiceGroupId, current: VoiceName): readonly VoiceChoice[];
  groupOf(voice: VoiceName): VoiceGroupId | undefined;
}

export function voiceChoices(listing: VoiceListing) {
  const catalog = createVoiceCatalog(listing);
  return {
    groupOf: voice => catalog.groupOf(voice),
    languages(current) {
      const currentGroup = catalog.groupOf(current);
      const items = catalog.languages.map(
        ({ id, label, provider }) =>
          ({
            label,
            group: id,
            description: [...(id === currentGroup ? [CURRENT_MARK] : []), PROVIDER_NAMES[provider]].join(
              DESCRIPTION_SEPARATOR
            ),
            heading: [label, PROVIDER_NAMES[provider]].join(DESCRIPTION_SEPARATOR)
          }) satisfies LanguageChoice
      );
      return [
        ...items.filter(item => item.group === currentGroup),
        ...items.filter(item => item.group !== currentGroup)
      ];
    },
    voicesIn: (group, current) =>
      catalog.voicesIn(group).map(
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
