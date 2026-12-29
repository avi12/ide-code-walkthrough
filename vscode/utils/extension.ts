import { KEY_PROVIDERS } from "@ide-code-walkthrough/shared";
import type { ApiProvider } from "@ide-code-walkthrough/shared";
import { selectedLines, selectionQuestion } from "@ide-code-walkthrough/shared/editor";
import { verifyProvider } from "@ide-code-walkthrough/shared/host";
import { type ClipPlayer, listOutputDevices } from "@ide-code-walkthrough/shared/host/os-audio";
import { setLocale, translate } from "@ide-code-walkthrough/shared/i18n";
import { CONFIG_KEYS } from "@ide-code-walkthrough/shared/settings";
import * as vscode from "vscode";

import { manageAgents, watchAgentConfig } from "@/vscode/utils/host/agents-command.ts";
import { bundledClipPlayer } from "@/vscode/utils/host/audio-output.ts";
import { chooseOutputDevice, type OutputPickerPorts } from "@/vscode/utils/host/output-command.ts";
import { showRecentChats } from "@/vscode/utils/host/recents-command.ts";
import { chooseNarrationVoice } from "@/vscode/utils/host/voice-command.ts";
import { showVoicePreview } from "@/vscode/utils/host/voice-preview.ts";
import { workspaceConfig } from "@/vscode/utils/host/vscode-adapters.ts";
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
    KEY_PROVIDERS.map(provider => ({
      label: provider.displayName,
      id: provider.id,
      provider
    })),
    { placeHolder }
  );
  return picked?.provider;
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

/** Asks for a voice, then plays a sample of the one picked. */
async function chooseVoice({ host, clipPlayer }: { host: WalkthroughHost; clipPlayer: ClipPlayer }) {
  const voiceName = await chooseNarrationVoice({
    voices: () => host.narrationVoices(),
    current: () => host.settings().narration.voice,
    save: chosen => host.chooseVoice(chosen),
    signIn: request => host.signInToVoices(request),
    signOut: provider => host.signOutOfVoices(provider),
    logo: provider => host.providerLogo(provider)
  });
  if (voiceName !== undefined) {
    showVoicePreview({
      subject: voiceName,
      clipPlayer,
      narrate: text => host.previewVoice(text)
    });
  }
}

/** Asks what to hear everything on, then plays a sample there. */
async function chooseOutput({
  host,
  clipPlayer,
  devices
}: {
  host: WalkthroughHost;
  clipPlayer: ClipPlayer;
  devices: OutputPickerPorts["devices"];
}) {
  const picked = await chooseOutputDevice({
    devices,
    current: clipPlayer.device,
    save: device => workspaceConfig.writer.update(CONFIG_KEYS.NARRATION_OUTPUT_DEVICE, device ?? "")
  });
  if (picked !== undefined) {
    showVoicePreview({
      subject: picked.label,
      clipPlayer,
      narrate: text => host.previewVoice(text)
    });
  }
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
  const clipPlayer = bundledClipPlayer(context.extensionUri);
  const commands = {
    [Command.ADD_AGENT]: () =>
      manageAgents({
        context,
        refresh: () => host.refreshAgents()
      }),
    [Command.MIC]: () => host.mic(),
    [Command.PICK_MODEL]: () => host.chat.pickModel(),
    [Command.PICK_EFFORT]: () => host.chat.pickEffort(),
    [Command.ASK]: () => askFromEditor(host),
    [Command.REPLY_TO_STEP]: () => host.replyToStep(),
    [Command.NEXT]: () => host.session.next(),
    [Command.PREVIOUS]: () => host.session.previous(),
    [Command.CANCEL]: () => host.session.cancel(),
    [Command.RESET]: () => host.session.reset(),
    [Command.SHOW_STEP]: () => host.showStep(),
    [Command.TOGGLE_EDITOR]: () => host.toggleEditor(),
    [Command.TOGGLE_AUTO_REGENERATE]: () => host.setAutoRegenerate(!host.chat.isAutoRegenerate),
    [Command.CHOOSE_VOICE]: () =>
      chooseVoice({
        host,
        clipPlayer
      }),
    [Command.CHOOSE_OUTPUT]: () =>
      chooseOutput({
        host,
        clipPlayer,
        devices: options.outputDevices ?? (() => listOutputDevices(clipPlayer.binary))
      }),
    [Command.REFRESH_AGENTS]: () => host.refreshAgents(),
    [Command.SET_API_KEY]: () =>
      setApiKey({
        host,
        verify: options.verify ?? verifyProvider
      }),
    [Command.CLEAR_API_KEY]: () => clearApiKey(host),
    [Command.RECENT_CHATS]: () => showRecentChats(host),
    [Command.CLEAR_RECENTS]: () => host.clearRecents(),
    [Command.OPEN_SETTINGS]: () => vscode.commands.executeCommand(VsCodeCommand.OPEN_SETTINGS, SETTINGS_FILTER)
    // The step's card registers the last one itself
  } satisfies Record<Exclude<Command, typeof Command.TOGGLE_PLAYBACK>, () => unknown>;
  context.subscriptions.push(
    host,
    watchAgentConfig(() => host.refreshAgents()),
    ...Object.entries(commands).map(([id, run]) => vscode.commands.registerCommand(id, run))
  );
}

export function deactivate() {}
