import * as vscode from "vscode";
import { API_PROVIDERS, apiProviderById } from "@ide-code-walkthrough/shared";
import type { ApiProvider } from "@ide-code-walkthrough/shared";
import { WalkthroughHost } from "./host/walkthrough-host.ts";
import { CHAT_VIEW_ID } from "./webview/chat-view-provider.ts";

const COMMAND_PREFIX = "codeWalkthrough";

const pickProvider = async (placeHolder: string): Promise<ApiProvider | undefined> => {
  const picked = await vscode.window.showQuickPick(
    API_PROVIDERS.filter((provider) => provider.access === "key-required" || provider.id === "openai-compatible").map(
      (provider) => ({ label: provider.displayName, id: provider.id })
    ),
    { placeHolder }
  );
  return picked === undefined ? undefined : apiProviderById(picked.id);
};

const setApiKey = async (host: WalkthroughHost): Promise<void> => {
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
  await host.apiKeys.set(provider, key);
  await host.refreshAgents();
  void vscode.window.showInformationMessage(`${provider.displayName} key saved.`);
};

const clearApiKey = async (host: WalkthroughHost): Promise<void> => {
  const provider = await pickProvider("Clear the API key for which provider?");
  if (provider === undefined) {
    return;
  }
  await host.apiKeys.clear(provider);
  await host.refreshAgents();
  void vscode.window.showInformationMessage(`${provider.displayName} key cleared.`);
};

const askFromPalette = async (host: WalkthroughHost): Promise<void> => {
  const question = await vscode.window.showInputBox({
    prompt: "What should the walkthrough explain?",
    placeHolder: "How does login work?",
    ignoreFocusOut: true
  });
  if (question === undefined || question.trim() === "") {
    return;
  }
  await host.chat.reveal();
  await host.session.ask(question);
};

const replyFromPalette = async (host: WalkthroughHost): Promise<void> => {
  const reply = await vscode.window.showInputBox({ prompt: "Reply about this step", ignoreFocusOut: true });
  if (reply !== undefined && reply.trim() !== "") {
    await host.session.reply(reply);
  }
};

export function activate(context: vscode.ExtensionContext): void {
  const host = new WalkthroughHost(context);
  const command = (name: string, run: () => unknown): vscode.Disposable =>
    vscode.commands.registerCommand(`${COMMAND_PREFIX}.${name}`, run);
  context.subscriptions.push(
    host,
    vscode.window.registerWebviewViewProvider(CHAT_VIEW_ID, host.chat, { webviewOptions: { retainContextWhenHidden: true } }),
    command("ask", () => askFromPalette(host)),
    command("replyToStep", () => replyFromPalette(host)),
    command("next", () => {
      host.session.next();
    }),
    command("previous", () => {
      host.session.previous();
    }),
    command("cancel", () => {
      host.session.cancel();
    }),
    command("reset", () => {
      host.session.reset();
    }),
    command("narrate", () => host.narrateCurrentStep()),
    command("refreshAgents", () => host.refreshAgents()),
    command("setApiKey", () => setApiKey(host)),
    command("clearApiKey", () => clearApiKey(host)),
    command("clearRecents", () => {
      host.clearRecents();
    }),
    command("openSettings", () => vscode.commands.executeCommand("workbench.action.openSettings", "@ext:Avi.code-walkthrough-vscode"))
  );
}

export function deactivate(): void {}
