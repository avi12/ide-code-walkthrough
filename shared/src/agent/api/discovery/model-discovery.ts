import { BuiltInAgentId } from "@/shared/src/agent-contract.ts";
import type { ApiKey, ApiProvider, BaseUrl } from "@/shared/src/agent/api/api-types.ts";
import { originOf, resolveUrl } from "@/shared/src/agent/api/api-types.ts";
import { authHeaders } from "@/shared/src/agent/api/transports/auth-headers.ts";
import { HTTP_TIMEOUTS_MS, HttpStatus, send } from "@/shared/src/agent/api/transports/http.ts";
import { HttpMethod } from "@/shared/src/agent/api/transports/http.ts";
import { HttpOutcomeKind } from "@/shared/src/agent/api/transports/http.ts";
import { parseOllamaTags, parseOpenAiModels } from "@/shared/src/agent/api/transports/openai-wire.ts";
import type { Result } from "@/shared/src/brand.ts";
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

interface Lookup {
  readonly provider: ApiProvider;
  readonly baseUrl: BaseUrl;
  readonly key: ApiKey | undefined;
}

interface Entry {
  readonly result: DiscoveryResult;
  readonly at: number;
}

const CACHE_LIFETIME_MS = 30_000;

function cacheKey({ provider, baseUrl }: Lookup) {
  return `${provider.id} ${baseUrl}`;
}

async function fetchModels({
  url,
  provider,
  key,
  parse
}: Pick<Lookup, "provider" | "key"> & {
  url: string;
  parse: (body: string) => Result<ModelId[]>;
}) {
  const outcome = await send({
    url,
    method: HttpMethod.GET,
    headers: {
      accept: "application/json",
      ...authHeaders({
        protocol: provider.protocol,
        key
      })
    },
    ...(provider.isLocal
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

  if (outcome.status !== HttpStatus.OK) {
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
    parsed.ok
      ? {
          kind: DiscoveryResultKind.FOUND,
          models: parsed.value
        }
      : {
          kind: DiscoveryResultKind.UNREACHABLE,
          reason: `unexpected reply: ${parsed.error}`
        }
  ) satisfies DiscoveryResult;
}

/** One uncached lookup: OpenAI-style `GET {baseUrl}/models`, and for Ollama also `GET {origin}/api/tags`. */
export async function discoverModels({ provider, baseUrl, key }: Lookup) {
  const openAiStyle = await fetchModels({
    url: resolveUrl({
      base: baseUrl,
      path: "models"
    }),
    provider,
    key,
    parse: parseOpenAiModels
  });
  const isOllamaFallback = provider.id === BuiltInAgentId.OLLAMA && openAiStyle.kind !== DiscoveryResultKind.FOUND;
  if (!isOllamaFallback) {
    return openAiStyle;
  }

  const tags = await fetchModels({
    url: `${originOf(baseUrl)}/api/tags`,
    provider,
    key,
    parse: parseOllamaTags
  });
  return (tags.kind === DiscoveryResultKind.FOUND ? tags : openAiStyle) satisfies DiscoveryResult;
}

/** Lists the models a server offers, cached per provider and address for 30 seconds. */
export function createModelDiscovery(now: () => number = Date.now) {
  const entries = new Map<string, Entry>();
  const refreshing = new Set<string>();
  function isFresh(entry: Entry | undefined) {
    return entry !== undefined && now() - entry.at < CACHE_LIFETIME_MS;
  }

  /** Looks up again whatever the cache holds, and caches the answer. */
  async function refresh(lookup: Lookup) {
    const found = await discoverModels(lookup);
    const id = cacheKey(lookup);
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

  return {
    /** The cached result when fresh, otherwise a new lookup (which is then cached). */
    async models(lookup: Lookup) {
      const entry = entries.get(cacheKey(lookup));
      return entry !== undefined && isFresh(entry) ? entry.result : refresh(lookup);
    },
    refresh,
    /** Never waits: the last lookup's models, refreshed in the background when stale. */
    cachedModels(lookup: Lookup) {
      const id = cacheKey(lookup);
      const entry = entries.get(id);
      const isDue = !isFresh(entry) && !refreshing.has(id);
      if (isDue) {
        refreshing.add(id);
        void refresh(lookup).finally(() => refreshing.delete(id));
      }

      return (entry?.result.kind === DiscoveryResultKind.FOUND ? entry.result.models : undefined) satisfies
        | readonly ModelId[]
        | undefined;
    }
  };
}

/** A model discovery with its own cache. */
export type ModelDiscovery = ReturnType<typeof createModelDiscovery>;

export const sharedModelDiscovery = createModelDiscovery();
