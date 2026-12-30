import type { VoiceListing, VoiceProvider } from "@ide-code-walkthrough/shared";
import type { StepView } from "@ide-code-walkthrough/shared/protocol";

import type { AgentEntry, FormValues, ProviderIcons, SettingsForm } from "@/jetbrains/src/settings/settings-form.ts";

/** How long after a component went away its successor still counts as the same one */
const SWAPPED_WITHIN_MS = 2000;

/**
 * What a development server's swap of a component would reset: the old instance leaves it, the new one takes it up.
 * It lives in this module, which a swap of the components that use it does not run again.
 */
function createSwapMemory<Kept>() {
  const left = new Map<
    string,
    {
      value: Kept;
      leftAt: number;
    }
  >();
  return {
    keep({ name, value }: { name: string; value: Kept }) {
      left.set(name, {
        value,
        leftAt: Date.now()
      });
    },
    take(name: string) {
      const last = left.get(name);
      return last && Date.now() - last.leftAt < SWAPPED_WITHIN_MS ? last.value : undefined;
    }
  };
}

let left: unknown;

/** What the host leaves when the whole plugin is swapped, which the next one goes on with. */
export const leftHost = {
  keep(handedOver: unknown) {
    left = handedOver;
  },
  take() {
    const handedOver = left;
    left = undefined;
    return handedOver;
  }
};

/** Whether each popup was open, by its button's name */
export const openPopups = createSwapMemory<boolean>();
/** The step the card showed, so a new card is not blank while it asks the host again */
export const shownSteps = createSwapMemory<StepView | undefined>();

/** What the Settings page shows, which a new page starts from while it reads everything again. */
export interface ShownSettings {
  readonly form: SettingsForm | undefined;
  readonly values: FormValues | undefined;
  readonly agents: readonly AgentEntry[];
  /** The list itself, not the catalog made of it: that has functions, which would be the ones from before the swap. */
  readonly listing: VoiceListing | undefined;
  readonly providerIcons: ProviderIcons | undefined;
}
export const shownSettings = createSwapMemory<ShownSettings>();
/** The voices' company picked on the Settings page while it has no voice to use */
export const browsedProviders = createSwapMemory<VoiceProvider | undefined>();
