import operatingSystem from "node:os";

// Asks an agent that speaks ACP which model it is on, by opening a session and sending it nothing.
import { BuiltInAgentId } from "@/shared/src/agent-contract.ts";
import { acpAgentId, acpAgentName, isAcpAgentId } from "@/shared/src/agent-contract.ts";
import type { AgentId } from "@/shared/src/agent-contract.ts";
import { locateCommand, readKnownAgents } from "@/shared/src/node/acp/agents/acp-agents.ts";
import { createAcpProcessPool } from "@/shared/src/node/acp/agents/acp-backend.ts";
import { LaunchKind } from "@/shared/src/node/acp/agents/acp-backend.ts";
import type { AcpServer } from "@/shared/src/node/acp/wire/acp-config.ts";
import { ACP_CLIS, isAcpCliTool } from "@/shared/src/node/cli/cli-acp-table.ts";

import { parseSessionModel, parseSessionModels } from "./default-model.ts";

/** An agent started through `npx` may have to be fetched first. */
const SESSION_TIMEOUT_MS = 60_000;

/** The command line tools that speak ACP too, and the arguments that make them; looking must not update them. */
const TOOL_ARGUMENTS: Readonly<Partial<Record<AgentId, readonly string[]>>> = {
  agy: ["acp"],
  copilot: ["--acp", "--no-auto-update"],
  opencode: ["acp"]
};

function serverOf(agent: AgentId) {
  if (isAcpAgentId(agent)) {
    return readKnownAgents().servers.find(server => acpAgentId(server.name) === agent);
  }

  const cli = isAcpCliTool(agent) ? ACP_CLIS[agent] : undefined;
  const args = cli?.args ?? TOOL_ARGUMENTS[agent];
  const name = acpAgentName(agent);
  if (args === undefined || name === undefined) {
    return undefined;
  }

  return {
    name,
    command: agent,
    args,
    env: cli && "env" in cli ? cli.env : {}
  } satisfies AcpServer;
}

export async function readSessionModel(agent: AgentId) {
  const server = serverOf(agent);
  const executable = server === undefined ? undefined : locateCommand(server.command);
  if (server === undefined || executable === undefined) {
    return undefined;
  }

  const pool = createAcpProcessPool();
  const launched = pool.acquire({
    agent: acpAgentId(server.name),
    server,
    executable,
    request: {
      projectRoot: operatingSystem.homedir(),
      prompt: "",
      resumeSessionId: undefined,
      model: undefined,
      effort: undefined
    }
  });
  if (launched.kind !== LaunchKind.LAUNCHED) {
    return undefined;
  }

  const timeout = setTimeout(() => pool.dispose(), SESSION_TIMEOUT_MS);
  try {
    const session = await launched.process.client.describeSession();
    const current = session === undefined ? undefined : parseSessionModel(session);
    // The others list their models in their own files or commands; Copilot's session says what the account may use
    const isListedBySession = isAcpAgentId(agent) || isAcpCliTool(agent) || agent === BuiltInAgentId.COPILOT;
    const isWithoutList = session === undefined || current === undefined || !isListedBySession;
    if (isWithoutList) {
      return current;
    }

    return {
      ...current,
      offered: parseSessionModels(session ?? {})
    };
  } finally {
    clearTimeout(timeout);
    pool.dispose();
  }
}
