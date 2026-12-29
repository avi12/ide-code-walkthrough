import type { OutputDevice } from "@ide-code-walkthrough/shared";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import { OUTPUT_ICONS } from "@ide-code-walkthrough/shared/page/output-icons.ts";
import { outputChoices } from "@ide-code-walkthrough/shared/settings";
import type { OutputChoice } from "@ide-code-walkthrough/shared/settings";
import * as vscode from "vscode";

import { svgUri } from "@/vscode/utils/host/svg-uri.ts";

interface OutputRow extends vscode.QuickPickItem {
  readonly choice: OutputChoice;
}

/** What the picker needs: the devices there are, the one in use, and where a choice is kept. */
export interface OutputPickerPorts {
  /** Undefined when they cannot be listed. */
  devices(): Promise<readonly OutputDevice[] | undefined>;
  current(): OutputDevice | undefined;
  save(device: OutputDevice | undefined): Promise<void>;
}

/** Picks what everything read aloud is heard on; undefined when dismissed or when there is nothing to pick from. */
export async function chooseOutputDevice(ports: OutputPickerPorts) {
  const devices = await ports.devices();
  if (devices === undefined) {
    void vscode.window.showWarningMessage(translate("audio_output_unlisted"));
    return undefined;
  }

  const chosen = ports.current();
  const rows = outputChoices({
    devices,
    chosen
  }).map(choice => {
    const { light, dark } = OUTPUT_ICONS[choice.kind];
    return {
      choice,
      label: choice.label,
      iconPath: {
        light: svgUri(light),
        dark: svgUri(dark)
      },
      ...(choice.device === chosen ? { description: translate("audio_output_in_use") } : {})
    } satisfies OutputRow;
  });
  const picked = await vscode.window.showQuickPick<OutputRow>(rows, {
    title: translate("audio_output"),
    placeHolder: translate("audio_output_placeholder")
  });
  if (picked === undefined) {
    return undefined;
  }

  await ports.save(picked.choice.device);
  return picked.choice;
}
