import { BuiltInAgentId } from "@/shared/src/agent-contract.ts";
import type { ApiKey, ApiProtocol, ApiProvider, BaseUrl } from "@/shared/src/agent/api/api-types.ts";
import { originOf, resolveUrl } from "@/shared/src/agent/api/api-types.ts";
import { authHeaders } from "@/shared/src/agent/api/transports/auth-headers.ts";
import { HTTP_STATUS, HTTP_TIMEOUTS_MS, send } from "@/shared/src/agent/api/transports/http.ts";
import { HttpMethod } from "@/shared/src/agent/api/transports/http.ts";
import { HttpOutcomeKind } from "@/shared/src/agent/api/transports/http.ts";
import type { WireResult } from "@/shared/src/agent/api/transports/openai-wire.ts";
import { parseOllamaTags, parseOpenAiModels } from "@/shared/src/agent/api/transports/openai-wire.ts";
import { WireResultKind } from "@/shared/src/agent/api/transports/openai-wire.ts";
import type { ModelId } from "@/shared/src/model.ts";
import { isRetryableStatus } from "@/shared/src/net/network-failure.ts";
import { RETRY_POLICIES } from "@/shared/src/net/retry.ts";

export const DiscoveryResultKind = {
  FOUND: "found",
  UNREACHABLE: "unreachable"
} as const;

/** What asking a server for its models came to. */
export type DiscoveryResult =
  | {
      readonly kind: typeof DiscoveryResultKind.FOUND;
      readonly models: readonly ModelId[];
    }
  | {
      readonly kind: typeof DiscoveryResultKind.UNREACHABLE;
      readonly reason: string;
      /** The network or the server failed just now, so an earlier list still holds. */
      readonly isPassing?: boolean;
    };

interface Entry {
  readonly result: DiscoveryResult;
  readonly at: number;
}

const CACHE_LIFETIME_MS = 30_000;

function cacheKey({ provider, baseUrl }: { provider: ApiProvider; baseUrl: BaseUrl }) {
  return `${provider.id} ${baseUrl}`;
}

async function fetchModels({
  url,
  key,
  protocol,
  isLocal,
  parse
}: {
  url: string;
  key: ApiKey | undefined;
  protocol: ApiProtocol;
  isLocal: boolean;
  parse: (body: string) => WireResult<ModelId[]>;
}) {
  const outcome = await send({
    url,
    method: HttpMethod.GET,
    headers: {
      accept: "application/json",
      ...authHeaders({
        protocol,
        key
      })
    },
    ...(isLocal
      ? { timeoutMs: HTTP_TIMEOUTS_MS.discovery }
      : {
          timeoutMs: HTTP_TIMEOUTS_MS.remoteDiscovery,
          retry: RETRY_POLICIES.request
        })
  });
  if (outcome.kind !== HttpOutcomeKind.RESPONSE) {
    return {
      kind: DiscoveryResultKind.UNREACHABLE,
      reason: outcome.kind,
      isPassing: true
    } satisfies DiscoveryResult;
  }

  if (outcome.status !== HTTP_STATUS.OK) {
    return {
      kind: DiscoveryResultKind.UNREACHABLE,
      reason: `HTTP ${outcome.status}`,
      isPassing: isRetryableStatus({
        status: outcome.status,
        isIdempotent: true
      })
    } satisfies DiscoveryResult;
  }

  const parsed = parse(outcome.body);
  return (
    parsed.kind === WireResultKind.PARSED
      ? {
          kind: DiscoveryResultKind.FOUND,
          models: parsed.value
        }
      : {
          kind: DiscoveryResultKind.UNREACHABLE,
          reason: `unexpected reply: ${parsed.reason}`
        }
  ) satisfies DiscoveryResult;
}

/** One uncached lookup: OpenAI-style `GET {baseUrl}/models`, and for Ollama also `GET {origin}/api/tags`. */
export async function discoverModels({
  provider,
  baseUrl,
  key
}: {
  provider: ApiProvider;
  baseUrl: BaseUrl;
  key: ApiKey | undefined;
}) {
  const openAiStyle = await fetchModels({
    url: resolveUrl({
      base: baseUrl,
      path: "models"
    }),
    key,
    protocol: provider.protocol,
    isLocal: provider.isLocal,
    parse: body => parseOpenAiModels(body)
  });
  const isOllamaFallback = provider.id === BuiltInAgentId.OLLAMA && openAiStyle.kind !== DiscoveryResultKind.FOUND;
  if (!isOllamaFallback) {
    return openAiStyle;
  }

  const tags = await fetchModels({
    url: `${originOf(baseUrl)}/api/tags`,
    key,
    protocol: provider.protocol,
    isLocal: provider.isLocal,
    parse: body => parseOllamaTags(body)
  });
  return (tags.kind === DiscoveryResultKind.FOUND ? tags : openAiStyle) satisfies DiscoveryResult;
}

interface Place {
  readonly provider: ApiProvider;
  readonly baseUrl: BaseUrl;
}

interface Lookup extends Place {
  readonly key: ApiKey | undefined;
}

/** Lists the models a server offers, cached per provider and address for 30 seconds. */
export function createModelDiscovery(now: () => number = Date.now) {
  const entries = new Map<string, Entry>();
  const refreshing = new Set<string>();
  function isStale(entry: Entry) {
    return now() - entry.at >= CACHE_LIFETIME_MS;
  }

  /** The last result for the place, however old; undefined when never asked. Never waits. */
  function cached(place: Place) {
    return entries.get(cacheKey(place))?.result;
  }

  /** Looks up again whatever the cache holds, and caches the answer. */
  async function refresh({ provider, baseUrl, key }: Lookup) {
    const found = await discoverModels({
      provider,
      baseUrl,
      key
    });
    const id = cacheKey({
      provider,
      baseUrl
    });
    const earlier = entries.get(id)?.result;
    const isKept =
      found.kind === DiscoveryResultKind.UNREACHABLE &&
      found.isPassing === true &&
      earlier?.kind === DiscoveryResultKind.FOUND;
    const result = isKept ? earlier : found;
    // Looked up again once this is stale, kept or not
    entries.set(id, {
      result,
      at: now()
    });
    return result;
  }

  /** True once for a caller that should refresh: the entry is missing or stale and nobody else is refreshing it. */
  function beginRefreshIfStale(place: Place) {
    const id = cacheKey(place);
    const entry = entries.get(id);
    const isDue = entry === undefined || isStale(entry);
    const shouldSkipRefresh = !isDue || refreshing.has(id);
    if (shouldSkipRefresh) {
      return false;
    }

    refreshing.add(id);
    return true;
  }

  function finishRefresh(place: Place) {
    refreshing.delete(cacheKey(place));
  }

  return {
    cached,
    /** The cached result when fresh, otherwise a new lookup (which is then cached). */
    async models(lookup: Lookup) {
      const entry = entries.get(cacheKey(lookup));
      return entry !== undefined && !isStale(entry) ? entry.result : refresh(lookup);
    },
    refresh,
    beginRefreshIfStale,
    finishRefresh,
    /** Never waits: the last lookup's models, refreshed in the background when stale. */
    cachedModels(lookup: Lookup) {
      if (beginRefreshIfStale(lookup)) {
        void refresh(lookup).finally(() => finishRefresh(lookup));
      }

      const result = cached(lookup);
      return (result?.kind === DiscoveryResultKind.FOUND ? result.models : undefined) satisfies
        | readonly ModelId[]
        | undefined;
    }
  };
}

/** A model discovery with its own cache. */
export type ModelDiscovery = ReturnType<typeof createModelDiscovery>;

export const sharedModelDiscovery = createModelDiscovery();
