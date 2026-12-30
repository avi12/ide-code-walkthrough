import { acpNameOf, BuiltInAgentId, isEditorAgentId } from "@/shared/src/agent-contract.ts";
import type { AcpAgentId } from "@/shared/src/agent-contract.ts";
import { createEditorModelBackend } from "@/shared/src/agent/editor-models/editor-model-backend.ts";
import { sharedEditorModels } from "@/shared/src/agent/editor-models/editor-models.ts";
import { createConversationMemory } from "@/shared/src/agent/run/conversation-memory.ts";
import { createCopilotAccount } from "@/shared/src/host/agent-setup/copilot-account.ts";
import { agentNameKey } from "@/shared/src/host/agent-setup/registry-rows.ts";
import { createVerifiedProviders } from "@/shared/src/host/agent-setup/verified-providers.ts";
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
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
  newMicrosoftCopilotState
} from "@/shared/src/node/index.ts";
import { sharedLocalModels } from "@/shared/src/node/models/local-models.ts";
import type { WalkthroughSettings } from "@/shared/src/settings/index.ts";

/**
 * The ACP agents that are not one of the installed command line tools again, such as `acp.json` naming "OpenCode"
 * beside opencode; the tool is kept, which lists its models.
 */
export function withoutDuplicates({ acp, tools }: { acp: readonly AcpAgentId[]; tools: readonly CliTool[] }) {
  const taken = new Set(
    tools.flatMap(tool => [CLI_DISPLAY_NAMES[tool], CLI_REGISTRY_NAMES[tool] ?? ""]).map(agentNameKey)
  );
  return acp.filter(agent => !taken.has(agentNameKey(acpNameOf(agent) ?? "")));
}

/** Which agents are here: the installed CLIs, the API providers whose key was verified, Microsoft Copilot, ACP agents. */
export function createAgentSources({
  files,
  settings,
  apiKeys,
  notifier,
  registry,
  isAcpFromIde = false
}: {
  files: ProjectFiles | undefined;
  settings: () => WalkthroughSettings;
  apiKeys: ApiKeys;
  notifier: HostPorts["notifier"];
  registry: AgentRegistry | undefined;
  /** The IDE's own ACP agents only; see `HostPorts.isAcpFromIde`. */
  isAcpFromIde?: boolean;
}) {
  const editorMemory = createConversationMemory();
  const verified = createVerifiedProviders();
  const copilotAccount = createCopilotAccount({ notifier });
  const copilotState = newMicrosoftCopilotState(copilotAccount.source);

  const tools =
    files &&
    createProjectTools({
      files
    });
  /** The agent's backend where it is no command line tool; it reads the project with our tools. */
  function nonCliBackend(agent: string) {
    if (tools === undefined) {
      return undefined;
    }

    if (isEditorAgentId(agent)) {
      return createEditorModelBackend({
        agent,
        models: sharedEditorModels,
        projectTools: () => tools,
        memory: editorMemory
      });
    }

    if (agent === BuiltInAgentId.MICROSOFT_COPILOT) {
      return createMicrosoftCopilotBackend({
        projectTools: () => tools,
        state: copilotState,
        onSignedOut: copilotAccount.offerSignIn
      });
    }

    const provider = API_PROVIDERS.find(candidate => candidate.id === agent);
    return (
      provider &&
      createApiAgentBackend({
        agent: provider.id,
        config: {
          baseUrl: target => baseUrlOrUndefined(settings().baseUrl(target.id)) ?? target.defaultBaseUrl,
          key: async target => apiKeyOrUndefined(await apiKeys.keyFor(target)),
          model: id => settings().model(id),
          effort: id => settings().effort(id)
        },
        projectTools: () => tools
      })
    );
  }

  const agents =
    registry ??
    createAgentRegistry({
      acp: createAcpAgents(),
      asTaken: query => sharedLocalModels.asTaken(query),
      nonCliBackend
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
        // Every OS reaches it, and a run says what is missing (a sign-in)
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
      copilotAccount.dispose();
      agents.dispose();
    }
  };
}

/** The agents on offer: what `createAgentSources` returns. */
export type AgentSources = ReturnType<typeof createAgentSources>;
