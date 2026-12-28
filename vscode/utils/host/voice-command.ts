import { needsSignIn, PROVIDER_NAMES } from "@ide-code-walkthrough/shared";
import type { VoiceListing, VoiceName, VoiceProvider } from "@ide-code-walkthrough/shared";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import type { SignInResult } from "@ide-code-walkthrough/shared/node";
import { voiceChoices } from "@ide-code-walkthrough/shared/settings";
import type { LanguageChoice, VoiceChoice } from "@ide-code-walkthrough/shared/settings";
import * as vscode from "vscode";

/** What the voice picker needs: the voices there are, the one in use, and where a choice is kept. */
export interface VoicePickerPorts {
  voices(): Promise<VoiceListing>;
  current(): VoiceName;
  save(voice: VoiceName): Promise<void>;
  /** Opens a company's own sign-in in a browser window; resolves when it ended. */
  signIn(provider: VoiceProvider): Promise<SignInResult>;
}

/** The warning when a company's voices cannot be listed, in the current locale. */
export function voicesUnavailable(provider: VoiceProvider) {
  return translate("voices_unavailable", PROVIDER_NAMES[provider]);
}

/** Tells the listener a company's voices need a sign-in, and signs in when they agree; the voices are there to pick next time. */
async function offerSignIn({ provider, ports }: { provider: VoiceProvider; ports: VoicePickerPorts }) {
  const company = PROVIDER_NAMES[provider];
  const action = translate("voices_sign_in", company);
  const answer = await vscode.window.showInformationMessage(translate("voices_sign_in_note", company), action);
  if (answer !== action) {
    return;
  }

  const result = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: translate("voices_sign_in_waiting")
    },
    () => ports.signIn(provider)
  );
  if (result.kind !== "signedIn") {
    void vscode.window.showWarningMessage(result.message);
  }
}

/** Picks the narration voice by language and company, then by name; both lists filter as you type. */
export async function chooseNarrationVoice(ports: VoicePickerPorts) {
  const listing = await ports.voices();
  for (const provider of listing.unavailable) {
    if (needsSignIn(provider)) {
      void offerSignIn({
        provider,
        ports
      });
    } else {
      void vscode.window.showWarningMessage(voicesUnavailable(provider));
    }
  }

  if (listing.voices.length === 0) {
    return undefined;
  }

  const choices = voiceChoices(listing);
  const current = ports.current();
  const language = await vscode.window.showQuickPick<LanguageChoice>(choices.languages(current), {
    title: translate("voice_language_title"),
    placeHolder: translate("voice_language_placeholder"),
    matchOnDescription: true
  });
  if (language === undefined) {
    return undefined;
  }

  const voice = await vscode.window.showQuickPick<VoiceChoice>(choices.voicesIn(language.group, current), {
    title: translate("voice_voice_title", language.heading),
    placeHolder: translate("voice_voice_placeholder"),
    matchOnDescription: true
  });
  if (voice === undefined) {
    return undefined;
  }

  await ports.save(voice.voice);
  return voice.voice;
}
