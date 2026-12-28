// The ACP registry's agents as Settings rows, so the list follows the registry instead of a list kept by hand: each
// agent not already listed (one of the command line tools, or one the IDE installed) is offered for install.
import { acpAgentId } from "@/shared/src/agent-contract.ts";
import type { AgentId } from "@/shared/src/agent-contract.ts";
import { configNameOf } from "@/shared/src/node/acp/registry/add-agent.ts";
import type { RegistryAgent } from "@/shared/src/node/acp/registry/registry-schema.ts";
import { CLI_REGISTRY_NAMES } from "@/shared/src/node/cli/cli-commands.ts";

/** What the IDE adds to the name of an agent it installed from the registry. */
const IDE_SUFFIX = " (jetbrains)";

/** A name as rows are matched by: lower case, without the IDE's suffix. */
export function agentNameKey(name: string) {
  return name.trim().toLowerCase().replace(IDE_SUFFIX, "");
}

/**
 * The registry agents not already among `listedNames`, each with the id it is offered under once installed.
 *
 * @param options - The registry's agents and the names of the rows there are.
 * @returns The agents to offer for install.
 * @example
 *   const rows = installableAgents({ registry, listedNames: ["Claude Code"] });
 *   rows.map(row => row.agent.name);
 */
export function installableAgents({
  registry,
  listedNames
}: {
  registry: readonly RegistryAgent[];
  listedNames: readonly string[];
}) {
  const taken = new Set([...listedNames, ...Object.values(CLI_REGISTRY_NAMES)].map(agentNameKey));
  return registry.flatMap(agent => {
    if (taken.has(agentNameKey(agent.name))) {
      return [];
    }

    const name = configNameOf(agent);
    if (name === undefined) {
      return [];
    }

    const id: AgentId = acpAgentId(name);
    return [
      {
        id,
        agent
      }
    ];
  });
}

/**
 * The landing page of the registry agent named `name`: its website, else its repository.
 *
 * @param options - The registry's agents and the name to find (a tool's own name or the registry's).
 * @returns The page's address, or undefined when the registry has none.
 * @example
 *   const url = landingPageOf({ registry, names: ["Grok Build"] });
 *   url;
 */
export function landingPageOf({ registry, names }: { registry: readonly RegistryAgent[]; names: readonly string[] }) {
  const keys = new Set(names.map(agentNameKey));
  const found = registry.find(agent => keys.has(agentNameKey(agent.name)));
  return found?.website ?? found?.repository ?? undefined;
}

/** An agent `installableAgents` offers. */
export type InstallableAgent = ReturnType<typeof installableAgents>[number];
