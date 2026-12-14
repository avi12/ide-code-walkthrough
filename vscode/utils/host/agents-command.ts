// "Add agent…": the ACP registry, a hand-written agent, or one to take out. All of them edit `~/.jetbrains/acp.json`.
import operatingSystem from "node:os";

import { translate } from "@ide-code-walkthrough/shared/i18n";
import {
  acpConfigPath,
  addRegistryAgent,
  ensureAcpConfig,
  readAcpConfig,
  readPublicRegistry,
  removeAcpServer
} from "@ide-code-walkthrough/shared/node";
import type { RegistryAgent } from "@ide-code-walkthrough/shared/node";
import * as vscode from "vscode";

const REGISTRY_CACHE_FILE = "acp-registry.json";

const AgentAction = {
  ADD: "add",
  CUSTOM: "custom",
  REMOVE: "remove"
} as const;

type AgentPick = vscode.QuickPickItem &
  (
    | {
        readonly action: typeof AgentAction.ADD;
        readonly agent: RegistryAgent;
      }
    | { readonly action: typeof AgentAction.CUSTOM | typeof AgentAction.REMOVE }
    | {
        readonly action?: never;
        readonly kind: vscode.QuickPickItemKind.Separator;
      }
  );

interface AgentCommandPorts {
  readonly context: vscode.ExtensionContext;
  readonly refresh: () => Promise<unknown>;
}

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function configFile() {
  return acpConfigPath(operatingSystem.homedir());
}

async function picks(context: vscode.ExtensionContext) {
  const own: AgentPick[] = [
    {
      action: AgentAction.CUSTOM,
      label: `$(edit) ${translate("agents_custom")}`,
      detail: translate("agents_custom_detail")
    },
    ...(readAcpConfig(configFile()).servers.length === 0
      ? []
      : [
          {
            action: AgentAction.REMOVE,
            label: `$(trash) ${translate("agents_remove")}`
          }
        ])
  ];
  try {
    const agents = await readPublicRegistry({
      cacheFile: vscode.Uri.joinPath(context.globalStorageUri, REGISTRY_CACHE_FILE).fsPath
    });
    return [
      ...own,
      {
        kind: vscode.QuickPickItemKind.Separator,
        label: translate("agents_registry")
      },
      ...agents.map(agent => ({
        action: AgentAction.ADD,
        agent,
        label: agent.name,
        description: agent.version,
        detail: agent.description ?? ""
      }))
    ] satisfies AgentPick[];
  } catch (error) {
    void vscode.window.showWarningMessage(translate("agents_registry_failed", reasonOf(error)));
    return own;
  }
}

async function add({ agent, refresh }: { agent: RegistryAgent; refresh: AgentCommandPorts["refresh"] }) {
  const name = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: translate("agents_installing", agent.name)
    },
    () => addRegistryAgent({ agent })
  );
  await refresh();
  void vscode.window.showInformationMessage(translate("agents_added", name));
}

async function openConfig() {
  await ensureAcpConfig(configFile());
  await vscode.window.showTextDocument(vscode.Uri.file(configFile()));
}

async function remove(refresh: AgentCommandPorts["refresh"]) {
  const picked = await vscode.window.showQuickPick(
    readAcpConfig(configFile()).servers.map(server => ({
      label: server.name,
      description: [server.command, ...server.args].join(" "),
      server
    })),
    { placeHolder: translate("agents_remove_pick") }
  );
  if (picked === undefined) {
    return;
  }

  await removeAcpServer({
    file: configFile(),
    name: picked.server.name
  });
  await refresh();
  void vscode.window.showInformationMessage(translate("agents_removed", picked.server.name));
}

/** Asks which agent server to add or remove, then does it. */
export async function manageAgents({ context, refresh }: AgentCommandPorts) {
  const picked = await vscode.window.showQuickPick<AgentPick>(picks(context), {
    placeHolder: translate("agents_pick"),
    matchOnDetail: true
  });
  try {
    switch (picked?.action) {
      case AgentAction.ADD:
        await add({
          agent: picked.agent,
          refresh
        });
        return;
      case AgentAction.CUSTOM:
        await openConfig();
        return;
      case AgentAction.REMOVE:
        await remove(refresh);
    }
  } catch (error) {
    void vscode.window.showErrorMessage(translate("agents_failed", reasonOf(error)));
  }
}

/** Looks for the agents anew when the config is saved in the editor. */
export function watchAgentConfig(refresh: AgentCommandPorts["refresh"]) {
  return vscode.workspace.onDidSaveTextDocument(document => {
    if (document.uri.fsPath.toLowerCase() === configFile().toLowerCase()) {
      void refresh();
    }
  });
}
