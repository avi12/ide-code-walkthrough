import path from "node:path";

import { acpNameOf, isEditorAgentId } from "@/shared/src/agent-contract.ts";
import type { AcpAgentId, EditorAgentId } from "@/shared/src/agent-contract.ts";
import { BuiltInAgentId } from "@/shared/src/agent-contract.ts";
import { createEditorModelBackend } from "@/shared/src/agent/editor-models/editor-model-backend.ts";
import { sharedEditorModels } from "@/shared/src/agent/editor-models/editor-models.ts";
import { createConversationMemory } from "@/shared/src/agent/run/conversation-memory.ts";
import { createVerifiedProviders } from "@/shared/src/host/agent-setup/verified-providers.ts";
import type { ApiKeys } from "@/shared/src/host/secrets/api-keys.ts";
import { createProjectTools } from "@/shared/src/host/tools/project-tools.ts";
import type { ProjectFiles } from "@/shared/src/host/tools/project-tools.ts";
import type { AgentId } from "@/shared/src/index.ts";
import { API_PROVIDERS, apiKeyOrUndefined, baseUrlOrUndefined, createApiAgentBackend } from "@/shared/src/index.ts";
import type { AgentRegistry } from "@/shared/src/node/agents/agent-registry.ts";
import { isAcpCliTool } from "@/shared/src/node/cli/cli-acp-table.ts";
import { CLI_DISPLAY_NAMES, CLI_REGISTRY_NAMES } from "@/shared/src/node/cli/cli-commands.ts";
import type { CliTool } from "@/shared/src/node/cli/cli-commands.ts";
import {
  createAcpAgents,
  createAgentRegistry,
  createMicrosoftCopilotBackend,
  MSAL_ADDON_FILE,
  newMicrosoftCopilotState
} from "@/shared/src/node/index.ts";
import { sharedLocalModels } from "@/shared/src/node/models/local-models.ts";
import type { WalkthroughSettings } from "@/shared/src/settings/index.ts";

/** What the registry installs add to an agent's name. */
const JETBRAINS_SUFFIX = " (jetbrains)";

/**
 * The ACP agents that are not one of the installed command line tools again, such as `acp.json` naming "OpenCode"
 * beside opencode; the tool is kept, which lists its models.
 */
export function withoutDuplicates({ acp, tools }: { acp: readonly AcpAgentId[]; tools: readonly CliTool[] }) {
  const taken = new Set(
    tools.flatMap(tool => [CLI_DISPLAY_NAMES[tool], CLI_REGISTRY_NAMES[tool] ?? ""]).map(name => name.toLowerCase())
  );
  return acp.filter(agent => {
    const name = acpNameOf(agent)?.toLowerCase().replace(JETBRAINS_SUFFIX, "") ?? "";
    return !taken.has(name);
  });
}

/** Which agents are here: the installed CLIs, the API providers whose key was verified, Microsoft Copilot, ACP agents. */
export function createAgentSources({
  files,
  settings,
  apiKeys,
  registry,
  nativeFolder,
  isAcpFromIde = false
}: {
  files: ProjectFiles | undefined;
  settings: () => WalkthroughSettings;
  apiKeys: ApiKeys;
  registry: AgentRegistry | undefined;
  nativeFolder: string | undefined;
  /** The IDE's own ACP agents only; see `HostPorts.isAcpFromIde`. */
  isAcpFromIde?: boolean;
}) {
  const editorMemory = createConversationMemory();
  const verified = createVerifiedProviders();
  const copilotState = newMicrosoftCopilotState({
    addonFile: nativeFolder === undefined ? undefined : path.join(nativeFolder, MSAL_ADDON_FILE)
  });

  function editorBackend({ agent, projectFiles }: { agent: EditorAgentId; projectFiles: ProjectFiles }) {
    const tools = createProjectTools({ files: projectFiles });
    return createEditorModelBackend({
      agent,
      models: sharedEditorModels,
      projectTools: () => tools,
      memory: editorMemory
    });
  }

  function copilotBackend(projectFiles: ProjectFiles) {
    const tools = createProjectTools({ files: projectFiles });
    return createMicrosoftCopilotBackend({
      projectTools: () => tools,
      state: copilotState
    });
  }

  function apiBackend({ agent, projectFiles }: { agent: string; projectFiles: ProjectFiles }) {
    const provider = API_PROVIDERS.find(candidate => candidate.id === agent);
    if (provider === undefined) {
      return undefined;
    }

    const tools = createProjectTools({ files: projectFiles });
    return createApiAgentBackend({
      agent: provider.id,
      config: {
        baseUrl: target => baseUrlOrUndefined(settings().baseUrl(target.id)) ?? target.defaultBaseUrl,
        key: async target => apiKeyOrUndefined(await apiKeys.keyFor(target)),
        model: id => settings().model(id),
        effort: id => settings().effort(id)
      },
      projectTools: () => tools
    });
  }

  const agents =
    registry ??
    createAgentRegistry({
      acp: createAcpAgents(),
      asTaken: query => sharedLocalModels.asTaken(query),
      nonCliBackend(agent) {
        if (files === undefined) {
          return undefined;
        }

        if (isEditorAgentId(agent)) {
          return editorBackend({
            agent,
            projectFiles: files
          });
        }

        return agent === BuiltInAgentId.MICROSOFT_COPILOT
          ? copilotBackend(files)
          : apiBackend({
              agent,
              projectFiles: files
            });
      }
    });

  /** The installed command line tools, less those whose ACP the IDE answers for. */
  function installedTools() {
    return agents.installed().filter(tool => !isAcpFromIde || !isAcpCliTool(tool));
  }

  return {
    registry: agents,
    async offered() {
      // A key is offered once its provider accepted it, never on being saved alone
      const withKeys = await Promise.all(
        API_PROVIDERS.map(async provider => {
          const key = await apiKeys.keyFor(provider);
          if (key === undefined) {
            return undefined;
          }

          const isAccepted = await verified.isAccepted({
            provider,
            address: settings().baseUrl(provider.id),
            key
          });
          return isAccepted ? provider.id : undefined;
        })
      );
      return [
        ...installedTools(),
        ...sharedEditorModels.agents(),
        ...withKeys.filter(id => id !== undefined),
        // Every OS reaches it, and a run says what is missing (a browser, a sign-in)
        BuiltInAgentId.MICROSOFT_COPILOT,
        ...withoutDuplicates({
          acp: agents.installedAcp(),
          tools: installedTools()
        })
      ] satisfies readonly AgentId[];
    },
    refresh() {
      agents.refresh();
      sharedLocalModels.forget();
      sharedEditorModels.refresh();
    },
    dispose() {
      agents.dispose();
    }
  };
}

/** The agents on offer: what `createAgentSources` returns. */
export type AgentSources = ReturnType<typeof createAgentSources>;
