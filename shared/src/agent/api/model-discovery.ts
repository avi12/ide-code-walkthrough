import type { ModelId } from "@/shared/src/model.ts";

import type { ApiKey, ApiProvider, BaseUrl } from "./api-types.ts";
import { originOf, resolveUrl } from "./api-types.ts";
import { HTTP_STATUS, HTTP_TIMEOUTS_MS, send } from "./http.ts";
import type { WireResult } from "./openai-wire.ts";
import { parseOllamaTags, parseOpenAiModels } from "./openai-wire.ts";

/** What asking a server for its models came to. */
export type DiscoveryResult =
  | {
      readonly kind: "found";
      readonly models: readonly ModelId[];
    }
  | {
      readonly kind: "unreachable";
      readonly reason: string;
    };

interface Entry {
  readonly result: DiscoveryResult;
  readonly at: number;
}

const CACHE_LIFETIME_MS = 30_000;

function cacheKey(provider: ApiProvider, baseUrl: BaseUrl): string {
  return `${provider.id} ${baseUrl}`;
}

async function fetchModels(
  url: string,
  key: ApiKey | undefined,
  parse: (body: string) => WireResult<ModelId[]>
): Promise<DiscoveryResult> {
  const outcome = await send({
    url,
    method: "GET",
    headers: {
      accept: "application/json",
      ...(key === undefined ? {} : { authorization: `Bearer ${key}` })
    },
    timeoutMs: HTTP_TIMEOUTS_MS.discovery
  });
  if (outcome.kind !== "response") {
    return {
      kind: "unreachable",
      reason: outcome.kind
    };
  }

  if (outcome.status !== HTTP_STATUS.ok) {
    return {
      kind: "unreachable",
      reason: `HTTP ${outcome.status}`
    };
  }

  const parsed = parse(outcome.body);
  return parsed.kind === "parsed"
    ? {
        kind: "found",
        models: parsed.value
      }
    : {
        kind: "unreachable",
        reason: `unexpected reply: ${parsed.reason}`
      };
}

/** One uncached lookup: OpenAI-style `GET {baseUrl}/models`, and for Ollama also `GET {origin}/api/tags`. */
export async function discoverModels(
  provider: ApiProvider,
  baseUrl: BaseUrl,
  key: ApiKey | undefined
): Promise<DiscoveryResult> {
  const openAiStyle = await fetchModels(resolveUrl(baseUrl, "models"), key, body => parseOpenAiModels(body));
  const isOllamaFallback = provider.id === "ollama" && openAiStyle.kind !== "found";
  if (!isOllamaFallback) {
    return openAiStyle;
  }

  const tags = await fetchModels(`${originOf(baseUrl)}/api/tags`, key, body => parseOllamaTags(body));
  return tags.kind === "found" ? tags : openAiStyle;
}

/** Lists the models a server offers, cached per provider and address for 30 seconds. */
export class ModelDiscovery {
  private readonly entries = new Map<string, Entry>();
  private readonly refreshing = new Set<string>();

  constructor(private readonly now: () => number = Date.now) {}

  /** The last result for `provider` at `baseUrl`, however old; undefined when never asked. Never waits. */
  cached(provider: ApiProvider, baseUrl: BaseUrl): DiscoveryResult | undefined {
    return this.entries.get(cacheKey(provider, baseUrl))?.result;
  }

  /** The cached result when fresh, otherwise a new lookup (which is then cached). */
  async models(provider: ApiProvider, baseUrl: BaseUrl, key: ApiKey | undefined): Promise<DiscoveryResult> {
    const entry = this.entries.get(cacheKey(provider, baseUrl));
    if (entry !== undefined && !this.isStale(entry)) {
      return entry.result;
    }

    return this.refresh(provider, baseUrl, key);
  }

  /** Looks up again whatever the cache holds, and caches the answer. */
  async refresh(provider: ApiProvider, baseUrl: BaseUrl, key: ApiKey | undefined): Promise<DiscoveryResult> {
    const result = await discoverModels(provider, baseUrl, key);
    this.entries.set(cacheKey(provider, baseUrl), {
      result,
      at: this.now()
    });
    return result;
  }

  /** True once for a caller that should refresh: the entry is missing or stale and nobody else is refreshing it. */
  beginRefreshIfStale(provider: ApiProvider, baseUrl: BaseUrl): boolean {
    const id = cacheKey(provider, baseUrl);
    const entry = this.entries.get(id);
    const isDue = entry === undefined || this.isStale(entry);
    if (!isDue || this.refreshing.has(id)) {
      return false;
    }

    this.refreshing.add(id);
    return true;
  }

  finishRefresh(provider: ApiProvider, baseUrl: BaseUrl): void {
    this.refreshing.delete(cacheKey(provider, baseUrl));
  }

  /** Never waits: the last lookup's models, refreshed in the background when stale. */
  cachedModels(provider: ApiProvider, baseUrl: BaseUrl, key: ApiKey | undefined): readonly ModelId[] | undefined {
    if (this.beginRefreshIfStale(provider, baseUrl)) {
      void this.refresh(provider, baseUrl, key).finally(() => this.finishRefresh(provider, baseUrl));
    }

    const result = this.cached(provider, baseUrl);
    return result?.kind === "found" ? result.models : undefined;
  }

  private isStale(entry: Entry): boolean {
    return this.now() - entry.at >= CACHE_LIFETIME_MS;
  }
}

export const sharedModelDiscovery = new ModelDiscovery();
