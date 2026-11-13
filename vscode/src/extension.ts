import { API_PROVIDERS, apiProviderById } from "@ide-code-walkthrough/shared";
import type { ApiProvider } from "@ide-code-walkthrough/shared";
import * as vscode from "vscode";

import { selectedLines, selectionQuestion } from "./editor/ask-prefill.ts";
import { chooseNarrationVoice } from "./host/voice-command.ts";
import { WalkthroughHost } from "./host/walkthrough-host.ts";
import type { HostOptions } from "./host/walkthrough-host.ts";
import { CHAT_VIEW_ID } from "./webview/chat-view-provider.ts";

const COMMAND_PREFIX = "codeWalkthrough";

async function pickProvider(placeHolder: string) {
  const picked = await vscode.window.showQuickPick(
    API_PROVIDERS.filter(provider => provider.access === "key-required" || provider.id === "openai-compatible").map(
      provider => ({
        label: provider.displayName,
        id: provider.id
      })
    ),
    { placeHolder }
  );
  return (picked === undefined ? undefined : apiProviderById(picked.id)) satisfies ApiProvider | undefined;
}

async function setApiKey(host: WalkthroughHost) {
  const provider = await pickProvider("Set the API key for which provider?");
  if (provider === undefined) {
    return;
  }

  const key = await vscode.window.showInputBox({
    prompt: `${provider.displayName} API key (kept in VS Code's secret storage; an environment variable overrides it)`,
    password: true,
    ignoreFocusOut: true
  });
  if (key === undefined || key.trim() === "") {
    return;
  }

  await host.apiKeys.set({
    provider,
    key
  });
  await host.refreshAgents();
  void vscode.window.showInformationMessage(`${provider.displayName} key saved.`);
}

async function setGeminiKey(host: WalkthroughHost) {
  const key = await vscode.window.showInputBox({
    prompt: "Gemini API key for the voice conversation (kept in VS Code's secret storage; GEMINI_API_KEY overrides it)",
    password: true,
    ignoreFocusOut: true
  });
  if (key === undefined || key.trim() === "") {
    return;
  }

  await host.geminiKeys.set(key);
  void vscode.window.showInformationMessage("Gemini API key saved.");
}

async function clearGeminiKey(host: WalkthroughHost) {
  await host.geminiKeys.clear();
  void vscode.window.showInformationMessage("Gemini API key cleared.");
}

async function clearApiKey(host: WalkthroughHost) {
  const provider = await pickProvider("Clear the API key for which provider?");
  if (provider === undefined) {
    return;
  }

  await host.apiKeys.clear(provider);
  await host.refreshAgents();
  void vscode.window.showInformationMessage(`${provider.displayName} key cleared.`);
}

/** The chat's prompt gets focus; with code selected in the editor, it starts as a question about that code. */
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
  await host.chat.reveal();
  host.focusPrompt(prefill);
}

async function replyFromPalette(host: WalkthroughHost) {
  const reply = await vscode.window.showInputBox({
    prompt: "Reply about this step",
    ignoreFocusOut: true
  });
  if (reply !== undefined && reply.trim() !== "") {
    await host.session.reply(reply);
  }
}

/** `options` is for tests; VS Code passes only the context. */
export function activate({ context, options = {} }: { context: vscode.ExtensionContext; options?: HostOptions }) {
  const host = new WalkthroughHost(context, options);
  function command({ name, run }: { name: string; run: () => unknown }) {
    return vscode.commands.registerCommand(`${COMMAND_PREFIX}.${name}`, run);
  }
  context.subscriptions.push(
    host,
    vscode.window.registerWebviewViewProvider(CHAT_VIEW_ID, host.chat, {
      webviewOptions: {
        retainContextWhenHidden: true
      }
    }),
    command({
      name: "ask",
      run: () => askFromEditor(host)
    }),
    command({
      name: "replyToStep",
      run: () => replyFromPalette(host)
    }),
    command({
      name: "next",
      run() {
        host.session.next();
      }
    }),
    command({
      name: "previous",
      run() {
        host.session.previous();
      }
    }),
    command({
      name: "cancel",
      run() {
        host.session.cancel();
      }
    }),
    command({
      name: "reset",
      run() {
        host.session.reset();
      }
    }),
    command({
      name: "narrate",
      run: () => host.narrateCurrentStep()
    }),
    command({
      name: "showStep",
      run() {
        host.showStep();
      }
    }),
    command({
      name: "chooseVoice",
      run: () =>
        chooseNarrationVoice({
          voices: () => host.narrationVoices(),
          current: () => host.settings().narration.voice,
          save: voice => host.chooseVoice(voice)
        })
    }),
    command({
      name: "refreshAgents",
      run: () => host.refreshAgents()
    }),
    command({
      name: "setApiKey",
      run: () => setApiKey(host)
    }),
    command({
      name: "clearApiKey",
      run: () => clearApiKey(host)
    }),
    command({
      name: "setGeminiKey",
      run: () => setGeminiKey(host)
    }),
    command({
      name: "clearGeminiKey",
      run: () => clearGeminiKey(host)
    }),
    command({
      name: "toggleVoice",
      run() {
        host.voice.toggle();
      }
    }),
    command({
      name: "clearRecents",
      run() {
        host.clearRecents();
      }
    }),
    command({
      name: "openSettings",
      run: () => vscode.commands.executeCommand("workbench.action.openSettings", "@ext:Avi.code-walkthrough-vscode")
    })
  );
}

export function deactivate() {}
