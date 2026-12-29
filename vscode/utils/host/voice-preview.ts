import { TOOLTIPS } from "@ide-code-walkthrough/shared/chat";
import { createVoicePreview } from "@ide-code-walkthrough/shared/host/audio";
import type { VoicePreviewPorts } from "@ide-code-walkthrough/shared/host/audio";
import { type ClipPlayer, createOsAudio } from "@ide-code-walkthrough/shared/host/os-audio";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import * as vscode from "vscode";

const Icon = {
  FROM_START: "debug-restart",
  PLAY: "play",
  PAUSE: "debug-pause"
} as const;

function warn(message: string) {
  vscode.window.showWarningMessage(message).then(undefined, () => undefined);
}

/**
 * Lets the user hear the voice or the audio output just picked, named by `subject`: a quick pick with the sample, and in its title the rewind (once there is
 * a clip) and play or pause; picking the sample plays or pauses it too. Closing it stops the sample.
 */
export function showVoicePreview({
  subject,
  clipPlayer,
  narrate
}: Pick<VoicePreviewPorts, "narrate"> & {
  readonly subject: string;
  readonly clipPlayer: ClipPlayer;
}) {
  const sample = translate("voice_preview_sample");
  const panel = vscode.window.createQuickPick();
  const fromStart: vscode.QuickInputButton = {
    iconPath: new vscode.ThemeIcon(Icon.FROM_START),
    tooltip: translate(TOOLTIPS.FROM_START)
  };
  const play: vscode.QuickInputButton = {
    iconPath: new vscode.ThemeIcon(Icon.PLAY),
    tooltip: translate("voice_preview_play")
  };
  const pause: vscode.QuickInputButton = {
    iconPath: new vscode.ThemeIcon(Icon.PAUSE),
    tooltip: translate(TOOLTIPS.PAUSE)
  };

  const preview = createVoicePreview({
    narrate,
    clips: post =>
      createOsAudio({
        clipPlayer,
        post,
        warn
      }),
    warn,
    onChange: render
  });

  function render() {
    panel.busy = !preview.isLoaded;
    panel.buttons = preview.isLoaded ? [fromStart, preview.isPlaying ? pause : play] : [];
  }

  panel.title = `${translate("a11y_preview")}: ${subject}`;
  panel.items = [{ label: sample }];
  panel.onDidTriggerButton(button => {
    if (button === fromStart) {
      preview.fromStart();
      return;
    }

    preview.toggle();
  });
  panel.onDidAccept(() => preview.toggle());
  panel.onDidHide(() => {
    preview.dispose();
    panel.dispose();
  });
  render();
  panel.show();
  preview.load(sample).catch(() => undefined);
}
