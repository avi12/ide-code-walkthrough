import type { AgentId } from "@/shared/src/agent-contract.ts";
import { EFFORTS, isAcpAgentId } from "@/shared/src/agent-contract.ts";
import { Effort } from "@/shared/src/agent-contract.ts";
import type { MessageKey } from "@/shared/src/i18n/catalogs.ts";

/** The catalog key of each level's label; read it with `t`. */
export const EFFORT_LABEL_KEYS = {
  low: "effort_low",
  medium: "effort_medium",
  high: "effort_high",
  xhigh: "effort_xhigh",
  max: "effort_max"
} as const satisfies Record<Effort, MessageKey>;

export function effortById(id: string | undefined) {
  return EFFORTS.find(effort => effort === id);
}

/** The levels each agent takes; one that is not here has no such setting. */
const EFFORTS_OF: Readonly<Partial<Record<AgentId, readonly Effort[]>>> = {
  claude: EFFORTS,
  codex: [Effort.LOW, Effort.MEDIUM, Effort.HIGH, Effort.XHIGH],
  copilot: [Effort.LOW, Effort.MEDIUM, Effort.HIGH, Effort.XHIGH],
  opencode: [Effort.HIGH, Effort.MAX],
  "anthropic-api": [Effort.LOW, Effort.MEDIUM, Effort.HIGH, Effort.MAX],
  "openai-api": [Effort.LOW, Effort.MEDIUM, Effort.HIGH]
};

/** The tools whose levels, if any, come with each model's listing (`effort-variants.ts`), not from the tool. */
const LISTED_LEVEL_AGENTS: ReadonlySet<AgentId> = new Set<AgentId>([
  "agy",
  "cursor-agent",
  "qwen",
  "grok",
  "kimi",
  "goose",
  "droid",
  "kiro-cli",
  "cline",
  "vibe-acp"
]);

/** Whether a saved level is kept for `agent`: one it always takes, or any where its models say which they have. */
export function acceptsEffort({ agent, effort }: { agent: AgentId; effort: Effort }) {
  return isAcpAgentId(agent) || LISTED_LEVEL_AGENTS.has(agent) || supportedEfforts(agent).includes(effort);
}

export function supportedEfforts(agent: AgentId) {
  return EFFORTS_OF[agent] ?? ([] satisfies readonly Effort[]);
}
