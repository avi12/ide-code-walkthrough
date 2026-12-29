import { needsSignIn, PROVIDER_NAMES } from "@ide-code-walkthrough/shared";
import type { VoiceListing, VoiceName, VoiceProvider } from "@ide-code-walkthrough/shared";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import { SignInResultKind, themedLogo } from "@ide-code-walkthrough/shared/node";
import type { Logo, SignInResult } from "@ide-code-walkthrough/shared/node";
import { voiceChoices } from "@ide-code-walkthrough/shared/settings";
import type { LanguageChoice, VoiceChoice } from "@ide-code-walkthrough/shared/settings";
import * as vscode from "vscode";

const ICON_SIZE = 16;
/** VS Code's own `icon.foreground`, which a file it draws cannot read. */
const IconColor = {
  LIGHT: "#424242",
  DARK: "#c5c5c5"
} as const;

/** What the voice picker needs: the voices there are, the one in use, and where a choice is kept. */
export interface VoicePickerPorts {
  voices(): Promise<VoiceListing>;
  current(): VoiceName;
  save(voice: VoiceName): Promise<void>;
  /** Opens a company's own sign-in in a browser window; resolves when it ended. */
  signIn(provider: VoiceProvider): Promise<SignInResult>;
  /** The company's logo, once it is downloaded. */
  logo(provider: VoiceProvider): Logo | undefined;
}

/** The warning when a company's voices cannot be listed, in the current locale. */
export function voicesUnavailable(provider: VoiceProvider) {
  return translate("voices_unavailable", PROVIDER_NAMES[provider]);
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
  if (result.kind === SignInResultKind.SIGNED_IN) {
    return true;
  }

  void vscode.window.showWarningMessage(result.message);
  return false;
}

async function readChoices(ports: VoicePickerPorts) {
  const listing = await ports.voices();
  return {
    unavailable: listing.unavailable,
    ...voiceChoices({
      listing,
      current: ports.current()
    })
  };
}

function logoUri({ logo, color }: { logo: Logo; color: string }) {
  const svg = themedLogo({
    logo: logo.dataUrl,
    size: ICON_SIZE,
    color
  });
  return vscode.Uri.parse(`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`);
}

/** The logo in the icon color of each kind of theme. */
function logoIcon(logo: Logo) {
  return {
    light: logoUri({
      logo,
      color: IconColor.LIGHT
    }),
    dark: logoUri({
      logo,
      color: IconColor.DARK
    })
  };
}

/** Picks whose voice, signing in first where it takes that; undefined when dismissed or when there are none to pick. */
async function chooseProvider(ports: VoicePickerPorts) {
  const choices = await readChoices(ports);
  const rows = choices.providers().map(choice => {
    const isSignInNeeded = choices.unavailable.includes(choice.provider) && needsSignIn(choice.provider);
    const logo = ports.logo(choice.provider);
    return {
      ...choice,
      ...(logo === undefined ? {} : { iconPath: logoIcon(logo) }),
      ...(isSignInNeeded ? { detail: translate("voices_sign_in_note", choice.label) } : {})
    };
  });
  const picked = await vscode.window.showQuickPick(rows, { title: translate("voice_provider_title") });
  if (picked === undefined) {
    return undefined;
  }

  const { provider } = picked;
  if (!choices.unavailable.includes(provider)) {
    return {
      provider,
      choices
    };
  }

  if (!needsSignIn(provider)) {
    void vscode.window.showWarningMessage(voicesUnavailable(provider));
    return undefined;
  }

  const isSignedIn = await signIn({
    provider,
    ports
  });
  return isSignedIn
    ? {
        provider,
        choices: await readChoices(ports)
      }
    : undefined;
}

/** Picks the narration voice: its provider, then its language where there are several, then its name. */
export async function chooseNarrationVoice(ports: VoicePickerPorts) {
  const chosen = await chooseProvider(ports);
  if (chosen === undefined) {
    return undefined;
  }

  const { provider, choices } = chosen;
  const languages = choices.languages(provider);
  const language =
    languages.length > 1
      ? await vscode.window.showQuickPick<LanguageChoice>(languages, {
          title: translate("voice_language_title", PROVIDER_NAMES[provider]),
          placeHolder: translate("voice_language_placeholder")
        })
      : languages[0];
  if (language === undefined) {
    return undefined;
  }

  const voice = await vscode.window.showQuickPick<VoiceChoice>(choices.voicesIn(language.group), {
    title: translate("voice_voice_title", [PROVIDER_NAMES[provider], language.label]),
    placeHolder: translate("voice_voice_placeholder")
  });
  if (voice === undefined) {
    return undefined;
  }

  await ports.save(voice.voice);
  return voice.voice;
}
