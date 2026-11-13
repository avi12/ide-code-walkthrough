import type { AgentId } from "@/shared/src/agent-contract.ts";
import type { ModelId } from "@/shared/src/model.ts";
import { modelId } from "@/shared/src/walkthrough/index.ts";

import type { ApiProvider } from "./api/api-types.ts";
import { apiProviderById } from "./api/api-types.ts";

const SUGGESTIONS: Readonly<Partial<Record<AgentId, readonly string[]>>> = {
  claude: ["opus", "sonnet", "haiku"],
  codex: ["gpt-5", "gpt-5-codex"],
  copilot: ["claude-sonnet-4.5", "gpt-5"],
  gemini: ["gemini-2.5-pro", "gemini-2.5-flash"],
  "anthropic-api": ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
  "openai-api": ["gpt-5", "gpt-5-mini"],
  "gemini-api": ["gemini-2.5-pro", "gemini-2.5-flash"],
  "meta-api": ["Llama-4-Maverick-17B-128E-Instruct-FP8", "Llama-3.3-70B-Instruct"],
  "xai-api": ["grok-4", "grok-code-fast-1"],
  "mistral-api": ["mistral-large-latest", "codestral-latest"],
  "deepseek-api": ["deepseek-chat", "deepseek-reasoner"],
  "groq-api": ["llama-3.3-70b-versatile", "openai/gpt-oss-120b"],
  "openrouter-api": ["anthropic/claude-sonnet-4.5", "openai/gpt-5"]
};

/** The models a server lists, as last looked up (the host wires this to `ModelDiscovery`); never waits. */
export type DiscoveredModels = (provider: ApiProvider) => readonly ModelId[] | undefined;

function isDiscoverable(provider: ApiProvider) {
  return provider.isLocal || provider.id === "openai-compatible";
}

/** The models worth suggesting per agent; the picker also takes any name the agent's own CLI accepts. */
export function modelSuggestions({ agent, discovered }: { agent: AgentId; discovered: DiscoveredModels }) {
  const fixed = (SUGGESTIONS[agent] ?? []).flatMap(name => modelId(name) ?? []);
  const provider = apiProviderById(agent);
  const isUndiscoverable = provider === undefined || !isDiscoverable(provider);
  if (isUndiscoverable) {
    return fixed;
  }

  return (discovered(provider) ?? fixed) satisfies readonly ModelId[];
}
