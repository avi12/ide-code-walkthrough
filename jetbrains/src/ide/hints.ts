import type { HostPorts } from "@ide-code-walkthrough/shared/host";
import { translate } from "@ide-code-walkthrough/shared/i18n";

/** How a JetBrains IDE words what the host tells the user. */
export const HINTS = {
  get narrationOff() {
    return translate("jb_hint_narration_off");
  }
} satisfies HostPorts["hints"];
