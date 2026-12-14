// Runs the command line tools of `cli-acp-table.ts` through the ACP backend.
import { acpAgentId, acpAgentName } from "@/shared/src/agent-contract.ts";
import type { AgentBackend } from "@/shared/src/agent-contract.ts";
import { createAcpBackend, createAcpProcessPool } from "@/shared/src/node/acp/agents/acp-backend.ts";

import { ACP_CLIS } from "./cli-acp-table.ts";
import type { AcpCli, AcpCliTool } from "./cli-acp-table.ts";

/** The processes of the ACP command line tools, and the backend that talks to each. */
export function createAcpCliAgents() {
  const pool = createAcpProcessPool();

  function backend({ tool, executable }: { tool: AcpCliTool; executable: () => string | undefined }) {
    const cli: AcpCli = ACP_CLIS[tool];
    const name = acpAgentName(cli.name);
    if (name === undefined) {
      return undefined;
    }

    const acp = createAcpBackend({
      agent: acpAgentId(name),
      server: () => ({
        name,
        command: tool,
        args: cli.args,
        env: cli.env ?? {}
      }),
      executable,
      pool
    });
    return {
      ...acp,
      agent: tool
    } satisfies AgentBackend;
  }

  return {
    backend,
    dispose() {
      pool.dispose();
    }
  };
}

/** The ACP command line tools made by `createAcpCliAgents`. */
export type AcpCliAgents = ReturnType<typeof createAcpCliAgents>;
