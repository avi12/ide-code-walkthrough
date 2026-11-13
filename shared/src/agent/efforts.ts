import type { AgentId, Effort } from "@/shared/src/agent-contract.ts";
import { EFFORTS } from "@/shared/src/agent-contract.ts";

export const EFFORT_LABELS: Readonly<Record<Effort, string>> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max"
};

export function effortById(id: string | undefined) {
  return EFFORTS.find(effort => effort === id);
}

/** The levels `agent` takes; empty when it has no such setting. */
function effortsOf(agent: AgentId) {
  switch (agent) {
    case "claude":
      return EFFORTS;
    case "codex":
    case "copilot":
      return ["low", "medium", "high", "xhigh"] satisfies readonly Effort[];
    case "opencode":
      return ["high", "max"] satisfies readonly Effort[];
    case "anthropic-api":
      return ["low", "medium", "high", "max"] satisfies readonly Effort[];
    case "openai-api":
      return ["low", "medium", "high"] satisfies readonly Effort[];
    case "gemini":
    case "gemini-api":
    case "meta-api":
    case "xai-api":
    case "mistral-api":
    case "deepseek-api":
    case "groq-api":
    case "openrouter-api":
    case "ollama":
    case "lm-studio":
    case "openai-compatible":
    case "microsoft-copilot":
      return [] satisfies readonly Effort[];
  }
}

export function supportedEfforts(agent: AgentId) {
  const supported: readonly Effort[] = effortsOf(agent);
  return supported;
}
