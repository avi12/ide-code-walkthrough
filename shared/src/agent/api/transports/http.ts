// One HTTP exchange over the global `fetch`, as a value: no throw for a status, a timeout or a closed port.
import { isRetryableStatus, isUnsentError } from "@/shared/src/net/network-failure.ts";
import { retryAfterMs, withRetry } from "@/shared/src/net/retry.ts";
import type { RetryPolicy } from "@/shared/src/net/retry.ts";

export const HttpStatus = {
  OK: 200,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  TOO_MANY_REQUESTS: 429,
  OVERLOADED: 529
} as const;

export const HTTP_TIMEOUTS_MS = {
  chatReply: 5 * 60_000,
  discovery: 1_500,
  /** A model list over the internet, which a slow link takes longer over than a server on this machine. */
  remoteDiscovery: 10_000
} as const;

export const HttpOutcomeKind = {
  RESPONSE: "response",
  TIMEOUT: "timeout",
  CANCELLED: "cancelled",
  /** No connection was made, so nothing was sent. */
  UNREACHABLE: "unreachable",
  /** The connection broke after the request may have arrived. */
  DROPPED: "dropped"
} as const;

export type HttpOutcome =
  | {
      readonly kind: typeof HttpOutcomeKind.RESPONSE;
      readonly status: number;
      readonly body: string;
      readonly retryAfterMs?: number;
      readonly isRobotCheck?: true;
    }
  | { readonly kind: typeof HttpOutcomeKind.TIMEOUT }
  | { readonly kind: typeof HttpOutcomeKind.CANCELLED }
  | { readonly kind: typeof HttpOutcomeKind.UNREACHABLE }
  | { readonly kind: typeof HttpOutcomeKind.DROPPED };

export const HttpMethod = {
  GET: "GET",
  POST: "POST"
} as const;

interface HttpRequestSpec {
  readonly url: string;
  readonly method: typeof HttpMethod.GET | typeof HttpMethod.POST;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
  readonly timeoutMs: number;
  readonly signal?: AbortSignal;
  /** For a site the usual `fetch` cannot read. */
  readonly fetch?: typeof globalThis.fetch;
  /** Retries what is safe to: a GET after any passing failure, a POST only when the server cannot have worked on it. */
  readonly retry?: RetryPolicy;
}

function verdict({ outcome, method }: { outcome: HttpOutcome; method: HttpRequestSpec["method"] }) {
  const isIdempotent = method === HttpMethod.GET;
  switch (outcome.kind) {
    case HttpOutcomeKind.RESPONSE:
      return isRetryableStatus({
        status: outcome.status,
        isIdempotent
      })
        ? { retryAfterMs: outcome.retryAfterMs }
        : undefined;
    case HttpOutcomeKind.UNREACHABLE:
      return {};
    case HttpOutcomeKind.TIMEOUT:
    case HttpOutcomeKind.DROPPED:
      return isIdempotent ? {} : undefined;
    case HttpOutcomeKind.CANCELLED:
      return undefined;
  }
}

export async function send(spec: HttpRequestSpec) {
  const { retry } = spec;
  if (retry === undefined) {
    return exchange(spec);
  }

  const outcome = await withRetry({
    attempt: () => exchange(spec),
    judge: result =>
      verdict({
        outcome: result,
        method: spec.method
      }),
    policy: retry,
    signal: spec.signal
  });
  return (spec.signal?.aborted === true ? { kind: HttpOutcomeKind.CANCELLED } : outcome) satisfies HttpOutcome;
}

/** Where Google sends a connection it finds too busy. */
const GOOGLE_ROBOT_CHECK = /^https:\/\/[^/]+\.google\.[^/]+\/sorry\//u;

/**
 * The site answered with a check for robots in place of what was asked: Cloudflare's in a header, Google's as a redirect.
 * https://developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/detect-response/
 */
export function isRobotCheck({ headers }: Pick<Response, "headers">) {
  return headers.get("cf-mitigated") === "challenge" || GOOGLE_ROBOT_CHECK.test(headers.get("location") ?? "");
}

async function exchange(spec: HttpRequestSpec) {
  const timeout = AbortSignal.timeout(spec.timeoutMs);
  const signal = spec.signal === undefined ? timeout : AbortSignal.any([spec.signal, timeout]);
  const { fetch = globalThis.fetch } = spec;
  try {
    const response = await fetch(spec.url, {
      method: spec.method,
      headers: spec.headers,
      body: spec.body ?? null,
      signal
    });
    const pause = retryAfterMs({ header: response.headers.get("retry-after") });
    return {
      kind: HttpOutcomeKind.RESPONSE,
      status: response.status,
      body: await response.text(),
      ...(pause === undefined ? {} : { retryAfterMs: pause }),
      ...(isRobotCheck(response) ? { isRobotCheck: true } : {})
    } satisfies HttpOutcome;
  } catch (error) {
    if (spec.signal?.aborted === true) {
      return { kind: HttpOutcomeKind.CANCELLED } satisfies HttpOutcome;
    }

    if (timeout.aborted) {
      return { kind: HttpOutcomeKind.TIMEOUT } satisfies HttpOutcome;
    }

    return {
      kind: isUnsentError(error) ? HttpOutcomeKind.UNREACHABLE : HttpOutcomeKind.DROPPED
    } satisfies HttpOutcome;
  }
}
