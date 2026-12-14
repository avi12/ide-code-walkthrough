import type { Voice, VoiceName } from "@ide-code-walkthrough/shared";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import { voiceChoices } from "@ide-code-walkthrough/shared/settings";
import type { LanguageChoice, VoiceChoice } from "@ide-code-walkthrough/shared/settings";
import * as vscode from "vscode";

/** What the voice picker needs: the voices there are, the one in use, and where a choice is kept. */
export interface VoicePickerPorts {
  voices(): Promise<readonly Voice[]>;
  current(): VoiceName;
  save(voice: VoiceName): Promise<void>;
}

/** The warning when the voice list cannot be fetched, in the current locale. */
export function voicesUnavailable() {
  return translate("voices_unavailable");
}

/** Picks the narration voice by language, then by name; both lists filter as you type. */
export async function chooseNarrationVoice(ports: VoicePickerPorts) {
  const voices = await ports.voices();
  if (voices.length === 0) {
    void vscode.window.showWarningMessage(voicesUnavailable());
    return undefined;
  }

  const choices = voiceChoices(voices);
  const current = ports.current();
  const language = await vscode.window.showQuickPick<LanguageChoice>(choices.languages(current), {
    title: translate("voice_language_title"),
    placeHolder: translate("voice_language_placeholder"),
    matchOnDescription: true
  });
  if (language === undefined) {
    return undefined;
  }

  const voice = await vscode.window.showQuickPick<VoiceChoice>(choices.voicesIn(language.locale, current), {
    title: translate("voice_voice_title", language.label),
    placeHolder: translate("voice_voice_placeholder"),
    matchOnDescription: true
  });
  if (voice === undefined) {
    return undefined;
  }

  await ports.save(voice.voice);
  return voice.voice;
}
