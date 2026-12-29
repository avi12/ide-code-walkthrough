import { translate } from "@/shared/src/i18n/index.ts";
import type { OutputDevice } from "@/shared/src/model.ts";
import { OutputKind, outputKind } from "@/shared/src/narration/speech/output-kind.ts";

/** One row of a list of audio outputs. */
export interface OutputChoice {
  /** Undefined for the system's default. */
  readonly device: OutputDevice | undefined;
  readonly label: string;
  readonly kind: OutputKind;
}

/**
 * The system's default, every device, and the chosen one also while it is not connected, which its label then says.
 * `devices` is undefined until they are known.
 */
export function outputChoices({
  devices,
  chosen
}: {
  devices: readonly OutputDevice[] | undefined;
  chosen: OutputDevice | undefined;
}) {
  const connected = devices ?? [];
  const isListed = chosen === undefined || connected.includes(chosen);
  const listed = isListed ? connected : [...connected, chosen];
  return [
    {
      device: undefined,
      label: translate("audio_output_default"),
      kind: OutputKind.SPEAKERS
    },
    ...listed.map(device => {
      const isMissing = devices?.includes(device) === false;
      return {
        device,
        label: isMissing ? translate("audio_output_missing", device) : device,
        kind: outputKind(device)
      };
    })
  ] satisfies OutputChoice[];
}
