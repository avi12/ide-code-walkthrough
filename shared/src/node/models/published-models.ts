// The models the hosted APIs have, from models.dev's public catalog: no API key is used to list them, and the request
// carries nothing of the user's.
import path from "node:path";

import { z } from "zod";

import { BuiltInAgentId } from "@/shared/src/agent-contract.ts";
import type { AgentId } from "@/shared/src/agent-contract.ts";
import type { ApiProviderId } from "@/shared/src/agent/api/api-types.ts";
import type { ListedModel } from "@/shared/src/agent/models/model-catalog.ts";
import { appFolder } from "@/shared/src/node/files/app-folder.ts";
import { readJson, writeJson } from "@/shared/src/node/files/json-file.ts";
import { CATALOG_URLS, fetchText, SIZE_LIMITS } from "@/shared/src/node/model-icons/sources.ts";
import { lenientList } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { DAY_MS } from "@/shared/src/time.ts";
import { modelId } from "@/shared/src/walkthrough/index.ts";

/** What the catalog calls each provider. It has Meta's models for another address than the one asked here. */
const CATALOG_NAMES = {
  [BuiltInAgentId.ANTHROPIC_API]: "anthropic",
  [BuiltInAgentId.OPENAI_API]: "openai",
  [BuiltInAgentId.GEMINI_API]: "google",
  [BuiltInAgentId.XAI_API]: "xai",
  [BuiltInAgentId.MISTRAL_API]: "mistral",
  [BuiltInAgentId.DEEPSEEK_API]: "deepseek",
  [BuiltInAgentId.GROQ_API]: "groq",
  [BuiltInAgentId.OPENROUTER_API]: "openrouter"
} as const satisfies Partial<Record<ApiProviderId, string>>;
type CatalogName = (typeof CATALOG_NAMES)[keyof typeof CATALOG_NAMES];

/** One that answers in text and can use tools, which is what reading a project takes; not one for images or sound. */
const usableModelSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  release_date: z.string().catch(""),
  tool_call: z.literal(true),
  modalities: z.object({ output: z.array(z.string()).refine(kinds => kinds.includes("text")) })
});
const catalogSchema = z.record(
  z.string(),
  z.object({ models: z.record(z.string(), z.unknown()).transform(Object.values).pipe(lenientList(usableModelSchema)) })
);

const keptModelSchema = z.object({
  id: z.string(),
  name: z.string()
});
/** What is kept of the catalog: a few percent of its size. */
const keptSchema = z.object({
  fetchedAt: z.number(),
  models: z.record(z.string(), z.array(keptModelSchema))
});
type Kept = z.infer<typeof keptSchema>;

/**
 * Each provider's models in the catalog's text, newest first.
 *
 * @param text - The body of models.dev's `api.json`.
 * @returns The models by the catalog's name of their provider.
 * @example
 *   const { openai = [] } = parsePublished(await response.text());
 */
export function parsePublished(text: string) {
  const catalog = catalogSchema.parse(JSON.parse(text));
  return Object.fromEntries(
    Object.values(CATALOG_NAMES).map(provider => [
      provider,
      (catalog[provider]?.models ?? [])
        .toSorted((first, second) => second.release_date.localeCompare(first.release_date))
        .map(({ id, name }) => ({
          id,
          name
        }))
    ])
  ) satisfies Kept["models"];
}

function catalogNameOf(agent: AgentId) {
  const names: Readonly<Partial<Record<AgentId, CatalogName>>> = CATALOG_NAMES;
  return names[agent];
}

/**
 * Reads the hosted APIs' models, kept on disk for every IDE of this user and downloaded again once a day.
 *
 * @param options - `file` is where they are kept; `download` gets the catalog's text.
 * @returns A reader of one agent's models: none for an agent the catalog does not have.
 * @example
 *   const read = createPublishedModels();
 *   const models = await read("openai-api");
 */
export function createPublishedModels({
  file = path.join(appFolder(), "api-models.json"),
  download = () =>
    fetchText({
      url: CATALOG_URLS.PROVIDERS,
      limit: SIZE_LIMITS.providers
    })
}: {
  file?: string;
  download?: () => Promise<string>;
} = {}) {
  let downloading: Promise<Kept | undefined> | undefined;

  async function fetchCatalog() {
    try {
      const value = {
        fetchedAt: Date.now(),
        models: parsePublished(await download())
      } satisfies Kept;
      await writeJson({
        file,
        value
      });
      return value;
    } catch (error) {
      console.warn("The hosted APIs' models were not downloaded", error);
      return undefined;
    }
  }

  /** One download at a time, whoever asks. */
  function refresh() {
    downloading ??= fetchCatalog().finally(() => {
      downloading = undefined;
    });
    return downloading;
  }

  return async function read(agent: AgentId) {
    const provider = catalogNameOf(agent);
    if (provider === undefined) {
      return [] satisfies ListedModel[];
    }

    const kept = keptSchema.safeParse(await readJson(file)).data;
    const isDue = kept !== undefined && Date.now() - kept.fetchedAt > DAY_MS;
    if (isDue) {
      // The old list serves until the next look
      void refresh();
    }

    const catalog = kept ?? (await refresh());
    return (catalog?.models[provider] ?? []).flatMap(({ id, name }) => {
      const parsedId = modelId(id);
      return parsedId === undefined
        ? []
        : [
            {
              id: parsedId,
              name,
              isListed: true
            }
          ];
    }) satisfies ListedModel[];
  };
}
