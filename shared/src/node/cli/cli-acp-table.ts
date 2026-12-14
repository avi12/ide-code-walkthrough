// The command line tools that are asked over the Agent Client Protocol: one row each, no code of their own. The ACP
// client keeps them read-only by rejecting every permission request that is not for reading or searching.
import { z } from "zod";

import { BuiltInAgentId } from "@/shared/src/agent-contract.ts";
import { createGuard } from "@/shared/src/guard.ts";

export interface AcpCli {
  /** As the ACP registry names it, so the same agent installed from there is not listed twice. */
  readonly name: string;
  readonly args: readonly string[];
  readonly env?: Readonly<Record<string, string>>;
}

/** Keyed by executable name; each invocation is the one the ACP registry publishes. */
export const ACP_CLIS = {
  gemini: {
    name: "Gemini CLI",
    args: ["--acp"]
  },
  "cursor-agent": {
    name: "Cursor",
    args: ["acp"]
  },
  qwen: {
    name: "Qwen Code",
    args: ["--acp"]
  },
  grok: {
    name: "Grok Build",
    args: ["agent", "stdio"]
  },
  kimi: {
    name: "Kimi Code",
    args: ["acp"]
  },
  goose: {
    name: "goose",
    args: ["acp"],
    // Its default mode edits without asking
    env: {
      GOOSE_MODE: "approve"
    }
  },
  droid: {
    name: "Factory Droid",
    args: ["exec", "--output-format", "acp-daemon"],
    env: {
      DROID_DISABLE_AUTO_UPDATE: "true",
      FACTORY_DROID_AUTO_UPDATE_ENABLED: "false"
    }
  },
  "kiro-cli": {
    name: "Kiro CLI",
    args: ["acp"]
  },
  cline: {
    name: "Cline",
    args: ["--acp"]
  },
  "vibe-acp": {
    name: "Mistral Vibe",
    args: []
  }
} as const satisfies Readonly<Record<string, AcpCli>>;

export type AcpCliTool = keyof typeof ACP_CLIS;

export const ACP_CLI_TOOLS = [
  BuiltInAgentId.GEMINI,
  BuiltInAgentId.CURSOR_AGENT,
  BuiltInAgentId.QWEN,
  BuiltInAgentId.GROK,
  BuiltInAgentId.KIMI,
  BuiltInAgentId.GOOSE,
  BuiltInAgentId.DROID,
  BuiltInAgentId.KIRO_CLI,
  BuiltInAgentId.CLINE,
  BuiltInAgentId.VIBE_ACP
] as const satisfies readonly AcpCliTool[];

export const isAcpCliTool = createGuard(z.enum(ACP_CLI_TOOLS));
