import { AccountState, PROVIDER_NAMES } from "@ide-code-walkthrough/shared";
import type { VoiceListing, VoiceName, VoiceProvider } from "@ide-code-walkthrough/shared";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import { SignInResultKind, SignOutResultKind, themedLogo } from "@ide-code-walkthrough/shared/node";
import type {
  Logo,
  SignedInAccount,
  SignInRequest,
  SignInResult,
  SignOutResult,
  tellAccount
} from "@ide-code-walkthrough/shared/node";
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
interface VoicePickerPorts {
  voices(): Promise<VoiceListing>;
  current(): VoiceName;
  save(voice: VoiceName): Promise<void>;
  /** Opens a company's own sign-in in a browser window; resolves when it ended. */
  signIn(request: SignInRequest): Promise<SignInResult>;
  /** Lets go of a company's account on this computer. */
  signOut(provider: VoiceProvider): Promise<SignOutResult>;
  /** Tells who is signed in to a company, and again once their picture is loaded. */
  tellAccount: typeof tellAccount;
  /** The company's logo, once it is downloaded. */
  logo(provider: VoiceProvider): Logo | undefined;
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

/** The logo in the icon color of each kind of theme. */
function logoIcon(logo: Logo) {
  function drawnIn(color: string) {
    return svgUri(
      themedLogo({
        logo: logo.dataUrl,
        size: ICON_SIZE,
        color
      })
    );
  }

  return {
    light: drawnIn(IconColor.LIGHT),
    dark: drawnIn(IconColor.DARK)
  };
}

/**
 * What can be done about the account on a company's row, beside picking it. A list has room for a picture on its buttons
 * alone, so whoever is signed in is seen on the one that changes who that is.
 */
function accountButtons({ company, person }: { company: ProviderChoice; person: SignedInAccount | undefined }) {
  const { account, label } = company;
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
          iconPath: person === undefined ? new vscode.ThemeIcon("arrow-swap") : svgUri(person.avatar),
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

function providerRow({
  company,
  logo,
  person
}: {
  company: ProviderChoice;
  logo: Logo | undefined;
  person: SignedInAccount | undefined;
}) {
  return {
    ...company,
    ...(logo === undefined ? {} : { iconPath: logoIcon(logo) }),
    ...(person === undefined ? {} : { detail: translate("voices_signed_in_as", person.label) }),
    buttons: accountButtons({
      company,
      person
    })
  } satisfies ProviderRow;
}

/** Shows the companies, each with buttons for the account there; undefined when dismissed. */
async function askProvider(ports: VoicePickerPorts) {
  const choices = await readChoices(ports);
  const companies = choices.providers();
  const people = new Map<VoiceProvider, SignedInAccount | undefined>();
  let isOpen = true;
  const picker = vscode.window.createQuickPick<ProviderRow>();
  picker.title = translate("voice_provider_title");
  picker.keepScrollPosition = true;

  function showRows() {
    const [active] = picker.activeItems;
    picker.items = companies.map(company =>
      providerRow({
        company,
        logo: ports.logo(company.provider),
        person: people.get(company.provider)
      })
    );

    if (active !== undefined) {
      picker.activeItems = picker.items.filter(({ provider }) => provider === active.provider);
    }
  }

  showRows();
  for (const { provider, account } of companies) {
    if (account === AccountState.SIGNED_IN) {
      void ports.tellAccount({
        provider,
        onAccount(person) {
          people.set(provider, person);

          if (isOpen) {
            showRows();
          }
        }
      });
    }
  }
  return new Promise<
    | {
        choices: typeof choices;
        company: ProviderChoice;
        action: ProviderAction;
      }
    | undefined
  >(resolve => {
    function answer({ row, action }: { row: ProviderRow | undefined; action: ProviderAction }) {
      resolve(
        row && {
          choices,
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
      isOpen = false;
      resolve(undefined);
      picker.dispose();
    });
    picker.show();
  });
}

/** Picks whose voice, signing in first where it takes that; undefined when dismissed or when there are none to pick. */
async function chooseProvider(ports: VoicePickerPorts) {
  let answer = await askProvider(ports);
  while (answer?.action === ProviderAction.DISCONNECT) {
    await signOut({
      provider: answer.company.provider,
      ports
    });
    answer = await askProvider(ports);
  }

  if (answer === undefined) {
    return undefined;
  }

  const { choices, company, action } = answer;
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
    void vscode.window.showWarningMessage(translate("voices_unavailable", PROVIDER_NAMES[provider]));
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
