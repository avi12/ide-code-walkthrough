import { AccountState, PROVIDER_NAMES } from "@ide-code-walkthrough/shared";
import type { VoiceListing, VoiceName, VoiceProvider } from "@ide-code-walkthrough/shared";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import { SignInResultKind, SignOutResultKind, themedLogo } from "@ide-code-walkthrough/shared/node";
import type { Logo, SignInRequest, SignInResult, SignOutResult } from "@ide-code-walkthrough/shared/node";
import { voiceChoices } from "@ide-code-walkthrough/shared/settings";
import type { LanguageChoice, ProviderChoice, VoiceChoice } from "@ide-code-walkthrough/shared/settings";
import * as vscode from "vscode";

import { svgUri } from "@/vscode/utils/host/svg-uri.ts";

const ICON_SIZE = 16;
/** VS Code's own `icon.foreground`, which a file it draws cannot read. */
const IconColor = {
  LIGHT: "#424242",
  DARK: "#c5c5c5"
} as const;

/** What the list of companies answers with a row: the company itself, or a button of the account there. */
const ProviderAction = {
  PICK: "pick",
  SIGN_IN: "signIn",
  SWITCH_ACCOUNT: "switchAccount",
  DISCONNECT: "disconnect"
} as const;
type ProviderAction = (typeof ProviderAction)[keyof typeof ProviderAction];

interface AccountButton extends vscode.QuickInputButton {
  readonly action: ProviderAction;
}

interface ProviderRow extends ProviderChoice, Omit<vscode.QuickPickItem, keyof ProviderChoice | "buttons"> {
  readonly buttons: readonly AccountButton[];
}

/** What the voice picker needs: the voices there are, the one in use, and where a choice is kept. */
export interface VoicePickerPorts {
  voices(): Promise<VoiceListing>;
  current(): VoiceName;
  save(voice: VoiceName): Promise<void>;
  /** Opens a company's own sign-in in a browser window; resolves when it ended. */
  signIn(request: SignInRequest): Promise<SignInResult>;
  /** Lets go of a company's account on this computer. */
  signOut(provider: VoiceProvider): Promise<SignOutResult>;
  /** The company's logo, once it is downloaded. */
  logo(provider: VoiceProvider): Logo | undefined;
}

/** The warning when a company's voices cannot be listed, in the current locale. */
export function voicesUnavailable(provider: VoiceProvider) {
  return translate("voices_unavailable", PROVIDER_NAMES[provider]);
}

/** Signs in, then lists the voices there are now; undefined, once the reason is said, when nobody signed in. */
async function signIn({ request, ports }: { request: SignInRequest; ports: VoicePickerPorts }) {
  const result = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: translate("voices_sign_in_waiting")
    },
    () => ports.signIn(request)
  );
  if (result.kind === SignInResultKind.SIGNED_IN) {
    return {
      provider: request.provider,
      choices: await readChoices(ports)
    };
  }

  void vscode.window.showWarningMessage(result.message);
  return undefined;
}

async function signOut({ provider, ports }: { provider: VoiceProvider; ports: VoicePickerPorts }) {
  const result = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: translate("voices_disconnecting", PROVIDER_NAMES[provider])
    },
    () => ports.signOut(provider)
  );
  if (result.kind === SignOutResultKind.FAILED) {
    void vscode.window.showWarningMessage(result.message);
  }
}

async function readChoices(ports: VoicePickerPorts) {
  return voiceChoices({
    listing: await ports.voices(),
    current: ports.current()
  });
}

function logoUri({ logo, color }: { logo: Logo; color: string }) {
  return svgUri(
    themedLogo({
      logo: logo.dataUrl,
      size: ICON_SIZE,
      color
    })
  );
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

/** What can be done about the account on a company's row, beside picking it. */
function accountButtons({ account, label }: ProviderChoice) {
  switch (account) {
    case AccountState.OPTIONAL:
      return [
        {
          action: ProviderAction.SIGN_IN,
          iconPath: new vscode.ThemeIcon("sign-in"),
          tooltip: translate("sign_in", label)
        }
      ];
    case AccountState.SIGNED_IN:
      return [
        {
          action: ProviderAction.SWITCH_ACCOUNT,
          iconPath: new vscode.ThemeIcon("arrow-swap"),
          tooltip: translate("voices_switch_account")
        },
        {
          action: ProviderAction.DISCONNECT,
          iconPath: new vscode.ThemeIcon("sign-out"),
          tooltip: translate("voices_disconnect")
        }
      ];
    default:
      return [];
  }
}

/** Shows the companies, each with buttons for the account there; undefined when dismissed. */
function askProvider({
  ports,
  choices
}: {
  ports: VoicePickerPorts;
  choices: Awaited<ReturnType<typeof readChoices>>;
}) {
  const rows = choices.providers().map(choice => {
    const logo = ports.logo(choice.provider);
    return {
      ...choice,
      ...(logo === undefined ? {} : { iconPath: logoIcon(logo) }),
      buttons: accountButtons(choice)
    } satisfies ProviderRow;
  });
  const picker = vscode.window.createQuickPick<ProviderRow>();
  picker.title = translate("voice_provider_title");
  picker.items = rows;
  return new Promise<
    | {
        company: ProviderChoice;
        action: ProviderAction;
      }
    | undefined
  >(resolve => {
    function answer({ row, action }: { row: ProviderRow | undefined; action: ProviderAction }) {
      resolve(
        row && {
          company: row,
          action
        }
      );
      picker.hide();
    }

    picker.onDidAccept(() =>
      answer({
        row: picker.selectedItems[0],
        action: ProviderAction.PICK
      })
    );
    picker.onDidTriggerItemButton(({ item, button }) =>
      answer({
        row: item,
        action: item.buttons.find(candidate => candidate === button)?.action ?? ProviderAction.PICK
      })
    );
    picker.onDidHide(() => {
      resolve(undefined);
      picker.dispose();
    });
    picker.show();
  });
}

/** Picks whose voice, signing in first where it takes that; undefined when dismissed or when there are none to pick. */
async function chooseProvider(ports: VoicePickerPorts) {
  let choices = await readChoices(ports);
  let answer = await askProvider({
    ports,
    choices
  });
  while (answer?.action === ProviderAction.DISCONNECT) {
    await signOut({
      provider: answer.company.provider,
      ports
    });
    choices = await readChoices(ports);
    answer = await askProvider({
      ports,
      choices
    });
  }

  if (answer === undefined) {
    return undefined;
  }

  const { company, action } = answer;
  const { provider, account, hasVoices } = company;
  const isSignIn = action !== ProviderAction.PICK || account === AccountState.REQUIRED;
  if (isSignIn) {
    return signIn({
      request: {
        provider,
        isAnotherAccount: action === ProviderAction.SWITCH_ACCOUNT
      },
      ports
    });
  }

  if (!hasVoices) {
    void vscode.window.showWarningMessage(voicesUnavailable(provider));
    return undefined;
  }

  return {
    provider,
    choices
  };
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
