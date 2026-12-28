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

/** The row that signs in to a company, under the languages. */
interface SignInChoice extends vscode.QuickPickItem {
  readonly signIn: VoiceProvider;
}

function signInChoice(provider: VoiceProvider) {
  const company = PROVIDER_NAMES[provider];
  return {
    label: translate("voices_sign_in", company),
    detail: translate("voices_sign_in_note", company),
    signIn: provider
  } satisfies SignInChoice;
}

/** Whether the listener is signed in now; a failure is said. */
async function signIn({ provider, ports }: { provider: VoiceProvider; ports: VoicePickerPorts }) {
  const result = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: translate("voices_sign_in_waiting")
    },
    () => ports.signIn(provider)
  );
  if (result.kind === "signedIn") {
    return true;
  }

  void vscode.window.showWarningMessage(result.message);
  return false;
}

/** Picks the language and company, signing in to one first when its row is picked; undefined when dismissed. */
async function chooseLanguage(ports: VoicePickerPorts) {
  let picked: LanguageChoice | SignInChoice | undefined;
  do {
    const listing = await ports.voices();
    for (const provider of listing.unavailable.filter(company => !needsSignIn(company))) {
      void vscode.window.showWarningMessage(voicesUnavailable(provider));
    }

    const choices = voiceChoices(listing);
    const rows = [...choices.languages(ports.current()), ...listing.unavailable.filter(needsSignIn).map(signInChoice)];
    picked =
      rows.length === 0
        ? undefined
        : await vscode.window.showQuickPick<LanguageChoice | SignInChoice>(rows, {
            title: translate("voice_language_title"),
            placeHolder: translate("voice_language_placeholder"),
            matchOnDescription: true
          });

    if (picked !== undefined && !("signIn" in picked)) {
      return {
        language: picked,
        choices
      };
    }
  } while (
    picked !== undefined &&
    (await signIn({
      provider: picked.signIn,
      ports
    }))
  );
  return undefined;
}

/** Picks the narration voice by language and company, then by name; both lists filter as you type. */
export async function chooseNarrationVoice(ports: VoicePickerPorts) {
  const chosen = await chooseLanguage(ports);
  if (chosen === undefined) {
    return undefined;
  }

  const { language, choices } = chosen;
  const voice = await vscode.window.showQuickPick<VoiceChoice>(choices.voicesIn(language.group, ports.current()), {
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
