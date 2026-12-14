import type { AgentId } from "@/shared/src/agent-contract.ts";
import { EFFORTS, isAcpAgentId, isEditorAgentId } from "@/shared/src/agent-contract.ts";
import { BuiltInAgentId, Effort } from "@/shared/src/agent-contract.ts";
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

/** The levels `agent` takes; empty when it has no such setting. */
function effortsOf(agent: AgentId) {
  if (isAcpAgentId(agent) || isEditorAgentId(agent)) {
    return [] satisfies readonly Effort[];
  }

  switch (agent) {
    case BuiltInAgentId.CLAUDE:
      return EFFORTS;
    case BuiltInAgentId.CODEX:
    case BuiltInAgentId.COPILOT:
      return [Effort.LOW, Effort.MEDIUM, Effort.HIGH, Effort.XHIGH] satisfies readonly Effort[];
    case BuiltInAgentId.OPENCODE:
      return [Effort.HIGH, Effort.MAX] satisfies readonly Effort[];
    // Their levels, if any, come with each model's listing
    case BuiltInAgentId.AGY:
    case BuiltInAgentId.GEMINI:
    case BuiltInAgentId.CURSOR_AGENT:
    case BuiltInAgentId.QWEN:
    case BuiltInAgentId.GROK:
    case BuiltInAgentId.KIMI:
    case BuiltInAgentId.GOOSE:
    case BuiltInAgentId.DROID:
    case BuiltInAgentId.KIRO_CLI:
    case BuiltInAgentId.CLINE:
    case BuiltInAgentId.VIBE_ACP:
      return [] satisfies readonly Effort[];
    case BuiltInAgentId.ANTHROPIC_API:
      return [Effort.LOW, Effort.MEDIUM, Effort.HIGH, Effort.MAX] satisfies readonly Effort[];
    case BuiltInAgentId.OPENAI_API:
      return [Effort.LOW, Effort.MEDIUM, Effort.HIGH] satisfies readonly Effort[];
    case BuiltInAgentId.GEMINI_API:
    case BuiltInAgentId.META_API:
    case BuiltInAgentId.XAI_API:
    case BuiltInAgentId.MISTRAL_API:
    case BuiltInAgentId.DEEPSEEK_API:
    case BuiltInAgentId.GROQ_API:
    case BuiltInAgentId.OPENROUTER_API:
    case BuiltInAgentId.OLLAMA:
    case BuiltInAgentId.LM_STUDIO:
    case BuiltInAgentId.OPENAI_COMPATIBLE:
    case BuiltInAgentId.MICROSOFT_COPILOT:
      return [] satisfies readonly Effort[];
  }
}

/** The tools whose levels, if any, come with each model's listing (`effort-variants.ts`), not from the tool. */
const LISTED_LEVEL_AGENTS: ReadonlySet<AgentId> = new Set<AgentId>([
  "agy",
  "gemini",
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
  const supported: readonly Effort[] = effortsOf(agent);
  return supported;
}
