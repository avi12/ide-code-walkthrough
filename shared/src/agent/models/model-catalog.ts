import type { AgentId, Effort } from "@/shared/src/agent-contract.ts";
import { BuiltInAgentId } from "@/shared/src/agent-contract.ts";
import type { ApiProvider } from "@/shared/src/agent/api/api-types.ts";
import { apiProviderById } from "@/shared/src/agent/api/api-types.ts";
import type { ModelId } from "@/shared/src/model.ts";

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
type LocalModelList = (agent: AgentId) => readonly ListedModel[];

/** The models a server lists, as last looked up (the host wires this to `ModelDiscovery`); never waits. */
type DiscoveredModels = (provider: ApiProvider) => readonly ModelId[] | undefined;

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

  const provider = apiProviderById(agent);
  const isAsked = provider !== undefined && isDiscoverable(provider);
  return (isAsked ? discovered(provider) : undefined) ?? ([] satisfies readonly ModelId[]);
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
