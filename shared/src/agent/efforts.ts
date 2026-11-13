import type { AgentId, Effort } from "@/shared/src/agent-contract.ts";
import { EFFORTS } from "@/shared/src/agent-contract.ts";

export const EFFORT_LABELS: Readonly<Record<Effort, string>> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max"
};

export function effortById(id: string | undefined): Effort | undefined {
  return EFFORTS.find((effort) => effort === id);
}

/** The levels `agent` takes; empty when it has no such setting. */
export function supportedEfforts(agent: AgentId): readonly Effort[] {
  switch (agent) {
    case "claude":
      return EFFORTS;
    case "codex":
    case "copilot":
      return ["low", "medium", "high", "xhigh"];
    case "opencode":
      return ["high", "max"];
    case "anthropic-api":
      return ["low", "medium", "high", "max"];
    case "openai-api":
      return ["low", "medium", "high"];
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
      return [];
  }
}
