import type { AgentId, Effort } from "@/shared/src/agent-contract.ts";
import { BuiltInAgentId } from "@/shared/src/agent-contract.ts";
import type { ApiProvider } from "@/shared/src/agent/api/api-types.ts";
import { apiProviderById } from "@/shared/src/agent/api/api-types.ts";
import type { ModelId } from "@/shared/src/model.ts";
import { modelId } from "@/shared/src/walkthrough/index.ts";

import { findListed } from "./effort-variants.ts";
import { readableModelName } from "./readable-name.ts";

/** A model as a tool's own local data lists it. */
export interface ListedModel {
  readonly id: ModelId;
  /** The tool's own name for it, where it gives one. Shown through `modelName`, which knows what to do without. */
  readonly name?: string | undefined;
  /** The alias the tool also takes for the newest model of this kind, such as Claude's `opus`. */
  readonly family?: string;
  /** The id the tool takes for each effort level, where it lists the model once per level. */
  readonly variants?: Readonly<Partial<Record<Effort, ModelId>>>;
  /** False for a model the tool names but does not offer for picking. */
  readonly isListed: boolean;
}

/** What a tool's local data lists, newest first, as last read; never waits. */
export type LocalModelList = (agent: AgentId) => readonly ListedModel[];

/** Hosted APIs with no discovery; the CLIs' models come from their own local data. */
const SUGGESTIONS: Readonly<Partial<Record<AgentId, readonly string[]>>> = {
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
  return provider.isLocal || provider.id === BuiltInAgentId.OPENAI_COMPATIBLE;
}

/** The models worth suggesting per agent; the picker also takes any name the agent's own CLI accepts. */
export function modelSuggestions({
  agent,
  local,
  discovered
}: {
  agent: AgentId;
  local: LocalModelList;
  discovered: DiscoveredModels;
}) {
  const listed = local(agent).filter(model => model.isListed);
  if (listed.length > 0) {
    return listed.map(model => model.id);
  }

  const fixed = (SUGGESTIONS[agent] ?? []).flatMap(name => modelId(name) ?? []);
  const provider = apiProviderById(agent);
  const isUndiscoverable = provider === undefined || !isDiscoverable(provider);
  if (isUndiscoverable) {
    return fixed;
  }

  return (discovered(provider) ?? fixed) satisfies readonly ModelId[];
}

/**
 * The model's name to show: in the tool's own words, an alias meaning the newest of its family; else read out of its id.
 * An id is never shown as it is.
 */
export function modelName({ model, listed }: { model: ModelId; listed: readonly ListedModel[] }) {
  const entry = findListed({
    model,
    listed
  });
  // Some tools repeat the id where the name should be
  const hasOwnName = entry?.name !== undefined && entry.name !== entry.id;
  return hasOwnName ? entry.name : readableModelName(entry?.id ?? model);
}
