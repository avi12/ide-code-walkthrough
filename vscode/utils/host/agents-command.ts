// "Add agent…": the ACP registry, a hand-written agent, or one to take out. All of them edit `~/.jetbrains/acp.json`.
import operatingSystem from "node:os";

import { installableAgents } from "@ide-code-walkthrough/shared/host";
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

const WEBSITE_BUTTON = {
  iconPath: new vscode.ThemeIcon("link-external"),
  tooltip: translate("agent_website")
} satisfies vscode.QuickInputButton;

function landingOf(agent: RegistryAgent) {
  return agent.website ?? agent.repository ?? undefined;
}

/** Shows the picks; a row's website button opens its page and leaves the list open. */
async function pickAgent(context: vscode.ExtensionContext) {
  const quickPick = vscode.window.createQuickPick<AgentPick>();
  quickPick.placeholder = translate("agents_pick");
  quickPick.matchOnDetail = true;
  quickPick.busy = true;
  quickPick.show();
  const picked = new Promise<AgentPick | undefined>(resolve => {
    quickPick.onDidTriggerItemButton(({ item }) => {
      const page = item.action === AgentAction.ADD ? landingOf(item.agent) : undefined;
      if (page !== undefined) {
        void vscode.env.openExternal(vscode.Uri.parse(page));
      }
    });
    quickPick.onDidAccept(() => resolve(quickPick.selectedItems[0]));
    quickPick.onDidHide(() => resolve(undefined));
  });
  quickPick.items = await picks(context);
  quickPick.busy = false;
  const result = await picked;
  quickPick.dispose();
  return result;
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
      // The ones already added are left out, as the JetBrains list does; each links to its landing page
      ...installableAgents({
        registry: agents,
        listedNames: readAcpConfig(configFile()).servers.map(server => server.name)
      }).map(({ agent }) => ({
        action: AgentAction.ADD,
        agent,
        label: agent.name,
        description: agent.version,
        detail: agent.description ?? "",
        buttons: landingOf(agent) === undefined ? [] : [WEBSITE_BUTTON]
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
  const picked = await pickAgent(context);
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
