import type { AgentId, AgentRequest } from "@/shared/src/agent-contract.ts";
import { collapseEffortVariants, withEffortVariant } from "@/shared/src/agent/models/effort-variants.ts";
import type { ListedModel } from "@/shared/src/agent/models/model-catalog.ts";

import type { DefaultModel } from "./default-model.ts";
import { MACHINE_SOURCES, readDefaultModel, readLocalModels } from "./read-models.ts";
import type { ModelSources } from "./read-models.ts";

/** Longer than the other lookups' lifetime: opencode's list takes a process to read. */
const CACHE_LIFETIME_MS = 300_000;

interface Entry {
  models: readonly ListedModel[];
  defaultModel?: DefaultModel | undefined;
  readAt: number;
}

/** Each tool's own models, read in the background; `onChange` says when a read brought something new. */
export function createLocalModels({
  sources = MACHINE_SOURCES,
  now = Date.now
}: {
  readonly sources?: ModelSources;
  readonly now?: () => number;
} = {}) {
  const entries = new Map<AgentId, Entry>();
  const listeners = new Set<() => void>();
  /** Asking a session starts the agent, so each is asked once until the agents are looked for anew. */
  const sessions = new Map<AgentId, Promise<DefaultModel | undefined>>();

  function askOnce({ agent, ask }: { agent: AgentId; ask: (agent: AgentId) => Promise<DefaultModel | undefined> }) {
    const asked = sessions.get(agent) ?? ask(agent);
    sessions.set(agent, asked);
    return asked;
  }

  function tellIfChanged({ before, after }: { before: unknown; after: unknown }) {
    if (JSON.stringify(after) === JSON.stringify(before)) {
      return;
    }

    for (const listener of listeners) {
      listener();
    }
  }

  async function refresh(agent: AgentId) {
    const previous = entries.get(agent)?.models ?? [];
    const previousDefault = entries.get(agent)?.defaultModel;
    // Marked as read first, so that callers meanwhile do not start another
    const entry: Entry = {
      models: previous,
      defaultModel: previousDefault,
      readAt: now()
    };
    entries.set(agent, entry);

    const { sessionModel } = sources;
    const read = await readLocalModels({
      agent,
      sources
    });
    // An ACP agent's list comes with its session's answer, so the last one stands until the next
    entry.models = collapseEffortVariants(read.length > 0 ? read : (previousDefault?.offered ?? []));
    tellIfChanged({
      before: previous,
      after: entry.models
    });
    // The session may take a while to answer, so the list does not wait for it
    entry.defaultModel = await readDefaultModel({
      agent,
      sources: {
        ...sources,
        ...(sessionModel && {
          sessionModel: asked =>
            askOnce({
              agent: asked,
              ask: sessionModel
            })
        })
      }
    });

    if (read.length === 0) {
      entry.models = collapseEffortVariants(entry.defaultModel?.offered ?? []);
    }

    tellIfChanged({
      before: previousDefault,
      after: entry.defaultModel
    });
  }

  /** The last read's models, however old, empty before the first. Never waits. */
  function listed(agent: AgentId) {
    const entry = entries.get(agent);
    const isFresh = entry !== undefined && now() - entry.readAt < CACHE_LIFETIME_MS;
    if (!isFresh) {
      void refresh(agent);
    }

    return entry?.models ?? ([] satisfies readonly ListedModel[]);
  }

  return {
    listed,
    /** The request with its model and effort as the tool takes them, from what was last read. Reads nothing. */
    asTaken({ agent, request }: { agent: AgentId; request: AgentRequest }) {
      const entry = entries.get(agent);
      return withEffortVariant({
        request,
        listed: entry?.models ?? [],
        defaultModel: entry?.defaultModel?.id
      });
    },
    /** The model the tool answers with when none is asked for, as last read. Never waits. */
    defaultOf(agent: AgentId) {
      listed(agent);
      return entries.get(agent)?.defaultModel;
    },
    /** Reads everything anew on the next look, asking each agent's session again too. */
    forget() {
      sessions.clear();

      for (const entry of entries.values()) {
        entry.readAt = Number.NEGATIVE_INFINITY;
      }
    },
    refresh,
    /** Calls `listener` after each change; the result stops that. */
    onChange(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}

/** A local model reader made by `createLocalModels`. */
export type LocalModels = ReturnType<typeof createLocalModels>;

/** The one reader the hosts share. */
export const sharedLocalModels = createLocalModels();
