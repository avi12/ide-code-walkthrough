import { API_PROVIDERS, ApiAccess, apiProviderById, BuiltInAgentId } from "@ide-code-walkthrough/shared";
import type { ApiProvider } from "@ide-code-walkthrough/shared";
import { selectedLines, selectionQuestion } from "@ide-code-walkthrough/shared/editor";
import { verifyProvider } from "@ide-code-walkthrough/shared/host";
import { createOsAudio } from "@ide-code-walkthrough/shared/host/os-audio";
import { setLocale, translate } from "@ide-code-walkthrough/shared/i18n";
import { signInToProvider } from "@ide-code-walkthrough/shared/node";
import * as vscode from "vscode";

import { manageAgents, watchAgentConfig } from "@/vscode/utils/host/agents-command.ts";
import { showRecentChats } from "@/vscode/utils/host/recents-command.ts";
import { chooseNarrationVoice } from "@/vscode/utils/host/voice-command.ts";
import { showVoicePreview } from "@/vscode/utils/host/voice-preview.ts";
import { createWalkthroughHost } from "@/vscode/utils/host/walkthrough-host.ts";
import type { WalkthroughHost } from "@/vscode/utils/host/walkthrough-host.ts";
import type { HostOptions } from "@/vscode/utils/host/walkthrough-host.ts";
import { Command, VsCodeCommand } from "@/vscode/utils/ids.ts";
import { chatPlaceSchema, hideLegacyViews, restoreChat } from "@/vscode/utils/native/chat-placement.ts";
import type { PlacementPorts } from "@/vscode/utils/native/chat-placement.ts";

/** The manifest's id of this extension, as the settings search filters by it. */
const SETTINGS_FILTER = "@ext:Avi.code-walkthrough-vscode";
const CHAT_PLACE_KEY = "chatPlace";

/** The chat's place is kept in the profile's global state, beside where VS Code keeps the view itself. */
function placementPorts({ globalState }: vscode.ExtensionContext) {
  return {
    commands: () => vscode.commands.getCommands(true),
    execute: (command, ...args) => vscode.commands.executeCommand(command, ...args),
    remembered: () => chatPlaceSchema.optional().catch(undefined).parse(globalState.get(CHAT_PLACE_KEY)),
    remember: place => globalState.update(CHAT_PLACE_KEY, place)
  } satisfies PlacementPorts;
}

async function pickProvider(placeHolder: string) {
  const picked = await vscode.window.showQuickPick(
    API_PROVIDERS.filter(
      provider => provider.access === ApiAccess.KEY_REQUIRED || provider.id === BuiltInAgentId.OPENAI_COMPATIBLE
    ).map(provider => ({
      label: provider.displayName,
      id: provider.id
    })),
    { placeHolder }
  );
  return (picked === undefined ? undefined : apiProviderById(picked.id)) satisfies ApiProvider | undefined;
}

const KEY_PAGE_BUTTON = {
  iconPath: new vscode.ThemeIcon("link-external"),
  tooltip: translate("api_key_get")
} satisfies vscode.QuickInputButton;

/**
 * Asks for the provider's key, with a button to the page that makes one, and checks it before it is kept: a key the
 * provider refuses is shown why, and Enter again keeps it anyway.
 */
async function askVerifiedKey({ provider, verify }: { provider: ApiProvider; verify: typeof verifyProvider }) {
  const input = vscode.window.createInputBox();
  input.prompt = translate("api_key_prompt", provider.displayName);
  input.password = true;
  input.ignoreFocusOut = true;
  input.buttons = provider.setupPage === undefined ? [] : [KEY_PAGE_BUTTON];
  let refused: string | undefined;
  const key = await new Promise<string | undefined>(resolve => {
    input.onDidTriggerButton(() => {
      if (provider.setupPage !== undefined) {
        void vscode.env.openExternal(vscode.Uri.parse(provider.setupPage));
      }
    });
    input.onDidChangeValue(() => {
      input.validationMessage = undefined;
    });
    input.onDidAccept(async () => {
      const typed = input.value.trim();
      if (typed === "") {
        return;
      }

      if (typed === refused) {
        resolve(typed);
        return;
      }

      input.busy = true;
      input.enabled = false;
      const result = await verify({
        provider,
        address: undefined,
        key: typed
      });
      input.busy = false;
      input.enabled = true;

      if (result.isOk) {
        resolve(typed);
        return;
      }

      refused = typed;
      input.validationMessage = {
        message: translate("api_key_refused", result.message),
        severity: vscode.InputBoxValidationSeverity.Warning
      };
    });
    input.onDidHide(() => resolve(undefined));
    input.show();
  });
  input.dispose();
  return key;
}

async function setApiKey({ host, verify }: { host: WalkthroughHost; verify: typeof verifyProvider }) {
  const provider = await pickProvider(translate("api_key_pick_set"));
  if (provider === undefined) {
    return;
  }

  const key = await askVerifiedKey({
    provider,
    verify
  });
  if (key === undefined) {
    return;
  }

  await host.apiKeys.set({
    provider,
    key
  });
  await host.refreshAgents();
  void vscode.window.showInformationMessage(translate("api_key_saved", provider.displayName));
}

async function clearApiKey(host: WalkthroughHost) {
  const provider = await pickProvider(translate("api_key_pick_clear"));
  if (provider === undefined) {
    return;
  }

  await host.apiKeys.clear(provider);
  await host.refreshAgents();
  void vscode.window.showInformationMessage(translate("api_key_cleared", provider.displayName));
}

/** The chat view opens with its question box focused; with code selected in the editor, it starts as a question about that code. */
async function askFromEditor(host: WalkthroughHost) {
  const editor = vscode.window.activeTextEditor;
  const selection = editor?.selection;
  const prefill =
    editor === undefined || selection === undefined || selection.isEmpty
      ? null
      : selectionQuestion({
          file: vscode.workspace.asRelativePath(editor.document.uri, false),
          lines: selectedLines({
            startLine: selection.start.line,
            endLine: selection.end.line,
            isEndAtLineStart: selection.end.character === 0
          })
        });
  host.focusPrompt(prefill);
}

/** VS Code's entry: it passes the context alone, as one positional argument. */
export function activate(context: vscode.ExtensionContext) {
  activateWith({ context });
}

/** Starts the extension; `options` is for tests. */
export function activateWith({ context, options = {} }: { context: vscode.ExtensionContext; options?: HostOptions }) {
  setLocale(vscode.env.language);
  const placement = placementPorts(context);
  // An earlier version moved VS Code's Chat view into this extension's container: give it back
  void restoreChat(placement)
    .then(() => hideLegacyViews(placement))
    .catch((error: unknown) => {
      console.warn("Code Walkthrough could not tidy its side bar:", error);
    });
  const host = createWalkthroughHost({
    context,
    options
  });
  function command({ id, run }: { id: Command; run: () => unknown }) {
    return vscode.commands.registerCommand(id, run);
  }
  context.subscriptions.push(
    host,
    watchAgentConfig(() => host.refreshAgents()),
    command({
      id: Command.ADD_AGENT,
      run: () =>
        manageAgents({
          context,
          refresh: () => host.refreshAgents()
        })
    }),
    command({
      id: Command.MIC,
      run() {
        host.mic();
      }
    }),
    command({
      id: Command.PICK_MODEL,
      run: () => host.chat.pickModel()
    }),
    command({
      id: Command.PICK_EFFORT,
      run: () => host.chat.pickEffort()
    }),
    command({
      id: Command.ASK,
      run: () => askFromEditor(host)
    }),
    command({
      id: Command.REPLY_TO_STEP,
      run() {
        host.replyToStep();
      }
    }),
    command({
      id: Command.NEXT,
      run() {
        host.session.next();
      }
    }),
    command({
      id: Command.PREVIOUS,
      run() {
        host.session.previous();
      }
    }),
    command({
      id: Command.CANCEL,
      run() {
        host.session.cancel();
      }
    }),
    command({
      id: Command.RESET,
      run() {
        host.session.reset();
      }
    }),
    command({
      id: Command.SHOW_STEP,
      run() {
        host.showStep();
      }
    }),
    command({
      id: Command.TOGGLE_EDITOR,
      run() {
        host.toggleEditor();
      }
    }),
    command({
      id: Command.TOGGLE_AUTO_REGENERATE,
      run() {
        host.setAutoRegenerate(!host.chat.isAutoRegenerate);
      }
    }),
    command({
      id: Command.CHOOSE_VOICE,
      async run() {
        const voice = await chooseNarrationVoice({
          voices: () => host.narrationVoices(),
          current: () => host.settings().narration.voice,
          save: chosen => host.chooseVoice(chosen),
          signIn: provider => signInToProvider({ provider })
        });
        if (voice === undefined) {
          return;
        }

        showVoicePreview({
          voiceName: voice,
          host: {
            narrate: text => host.previewVoice(text),
            clips: post =>
              createOsAudio({
                post,
                warn(message) {
                  vscode.window.showWarningMessage(message).then(undefined, () => undefined);
                }
              }).clips
          }
        });
      }
    }),
    command({
      id: Command.REFRESH_AGENTS,
      run: () => host.refreshAgents()
    }),
    command({
      id: Command.SET_API_KEY,
      run: () =>
        setApiKey({
          host,
          verify: options.verify ?? verifyProvider
        })
    }),
    command({
      id: Command.CLEAR_API_KEY,
      run: () => clearApiKey(host)
    }),
    command({
      id: Command.RECENT_CHATS,
      run() {
        showRecentChats(host);
      }
    }),
    command({
      id: Command.CLEAR_RECENTS,
      run() {
        host.clearRecents();
      }
    }),
    command({
      id: Command.OPEN_SETTINGS,
      run: () => vscode.commands.executeCommand(VsCodeCommand.OPEN_SETTINGS, SETTINGS_FILTER)
    })
  );
}

export function deactivate() {}
