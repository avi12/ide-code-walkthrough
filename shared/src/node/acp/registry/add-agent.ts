import operatingSystem from "node:os";
import path from "node:path";

import { acpAgentName } from "@/shared/src/agent-contract.ts";
import { locateCommand } from "@/shared/src/node/acp/agents/acp-agents.ts";
import type { AcpServer } from "@/shared/src/node/acp/wire/acp-config.ts";
import { acpConfigPath } from "@/shared/src/node/acp/wire/acp-config.ts";
import { CLI_DISPLAY_NAMES } from "@/shared/src/node/cli/cli-commands.ts";

import { installBinary, platformKey } from "./binary-install.ts";
import { writeAcpServer } from "./config-edit.ts";
import { PACKAGE_LAUNCHERS } from "./launchers.ts";
import type { RegistryAgent } from "./registry-schema.ts";

/** An agent called like a command line tool would be taken for that tool and left out of the list. */
export function configNameOf(agent: Pick<RegistryAgent, "name">) {
  const isToolName = Object.values(CLI_DISPLAY_NAMES).some(
    tool => tool.toLowerCase() === agent.name.trim().toLowerCase()
  );
  return acpAgentName(isToolName ? `${agent.name} (ACP)` : agent.name);
}

/** The package runner that starts the agent, when this machine has it. */
function packageLaunch({ agent, locate }: { agent: RegistryAgent; locate: (command: string) => string | undefined }) {
  for (const { kind, command, leading } of PACKAGE_LAUNCHERS) {
    const target = agent.distribution[kind];
    if (target !== undefined && locate(command) !== undefined) {
      return {
        command,
        args: [...leading, target.package, ...(target.args ?? [])],
        env: target.env ?? {}
      };
    }
  }
  return undefined;
}

export interface AddAgentOptions {
  readonly agent: RegistryAgent;
  readonly home?: string;
  readonly locate?: (command: string) => string | undefined;
  /** Stops an add that is still downloading: nothing is written and it throws. */
  readonly signal?: AbortSignal;
}

/**
 * Writes the agent into `~/.jetbrains/acp.json`, where IntelliJ reads it too. A package is fetched by its runner on the
 * first start; a binary is downloaded now.
 */
export async function addRegistryAgent({
  agent,
  home = operatingSystem.homedir(),
  locate = locateCommand,
  signal
}: AddAgentOptions) {
  const name = configNameOf(agent);
  if (name === undefined) {
    throw new Error(`The registry gives agent ${agent.id} no name`);
  }

  let launch: Omit<AcpServer, "name"> | undefined = packageLaunch({
    agent,
    locate
  });
  const binary = agent.distribution.binary?.[platformKey(process)];
  if (launch === undefined && binary !== undefined) {
    launch = {
      command: await installBinary({
        agent,
        target: binary,
        root: path.join(home, ".jetbrains", "acp-binaries"),
        ...(signal === undefined ? {} : { signal })
      }),
      args: binary.args ?? [],
      env: binary.env ?? {}
    };
  }

  if (launch === undefined) {
    const runners = PACKAGE_LAUNCHERS.filter(({ kind }) => agent.distribution[kind] !== undefined);
    const missing = runners.map(runner => runner.command).join(", ");
    throw new Error(
      missing === "" ? `${agent.name} has no build for this system` : `${agent.name} needs ${missing} on PATH`
    );
  }

  signal?.throwIfAborted();
  await writeAcpServer({
    file: acpConfigPath(home),
    server: {
      name,
      ...launch
    } satisfies AcpServer
  });
  return name;
}
