import type { Voice, VoiceName } from "@ide-code-walkthrough/shared";
import * as vscode from "vscode";

import { voiceChoices } from "@/vscode/src/settings/voice-choice.ts";
import type { LanguageChoice, VoiceChoice } from "@/vscode/src/settings/voice-choice.ts";

export interface VoicePickerPorts {
  voices(): Promise<readonly Voice[]>;
  current(): VoiceName;
  save(voice: VoiceName): Promise<void>;
}

export const VOICES_UNAVAILABLE = "Couldn't get the Read Aloud voice list. Check the connection and try again.";

/** Picks the narration voice by language, then by name; both lists filter as you type. */
export const chooseNarrationVoice = async (ports: VoicePickerPorts): Promise<VoiceName | undefined> => {
  const voices = await ports.voices();
  if (voices.length === 0) {
    void vscode.window.showWarningMessage(VOICES_UNAVAILABLE);
    return undefined;
  }

  const choices = voiceChoices(voices);
  const current = ports.current();
  const language = await vscode.window.showQuickPick<LanguageChoice>(choices.languages(current), {
    title: "Narration voice (1 of 2): language",
    placeHolder: "Type to find a language",
    matchOnDescription: true
  });
  if (language === undefined) {
    return undefined;
  }

  const voice = await vscode.window.showQuickPick<VoiceChoice>(choices.voicesIn(language.locale, current), {
    title: `Narration voice (2 of 2): ${language.label}`,
    placeHolder: "Type to find a voice",
    matchOnDescription: true
  });
  if (voice === undefined) {
    return undefined;
  }

  await ports.save(voice.voice);
  return voice.voice;
};
