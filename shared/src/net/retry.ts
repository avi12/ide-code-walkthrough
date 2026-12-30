// The one retry and backoff policy: exponential delays with jitter, a bounded number of attempts, the server's
// Retry-After honored, and every wait cut at once by an abort signal.
import { MILLISECONDS_PER_SECOND } from "@/shared/src/time.ts";

export interface RetryPolicy {
  /** The first try and every retry of it; `Infinity` for a wait that only a cancel ends. */
  readonly attempts: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
}

export const RETRY_POLICIES = {
  /** A request somebody is waiting for. */
  request: {
    attempts: 3,
    baseDelayMs: 500,
    maxDelayMs: 8_000
  },
  /** Free speech synthesis, whose gateway turns a share of connections down. */
  speech: {
    attempts: 5,
    baseDelayMs: 300,
    maxDelayMs: 1_500
  },
  /** A live conversation that dropped. */
  reconnect: {
    attempts: 5,
    baseDelayMs: 500,
    maxDelayMs: 8_000
  },
  /** An answer cut off by the network: waits for it to come back. */
  offline: {
    attempts: Number.POSITIVE_INFINITY,
    baseDelayMs: 2_000,
    maxDelayMs: 60_000
  }
} as const satisfies Record<string, RetryPolicy>;

/** A server asking for a longer pause than this is not waited for. */
const MAX_RETRY_AFTER_MS = 60_000;
const HALF = 0.5;

/** What makes a result worth another attempt. */
export interface RetryVerdict {
  readonly retryAfterMs?: number | undefined;
}

/** A `Retry-After` header (seconds, or a date) as milliseconds from `now`; undefined when it says nothing usable. */
export function retryAfterMs({ header, now = Date.now() }: { header: string | null; now?: number }) {
  if (header === null || header.trim() === "") {
    return undefined;
  }

  const seconds = Number(header);
  const delay = Number.isNaN(seconds) ? Date.parse(header) - now : seconds * MILLISECONDS_PER_SECOND;
  return Number.isNaN(delay) ? undefined : Math.max(0, delay);
}

/** The pause before retry number `retry` (1-based): doubling up to the cap, the upper half of it random. */
export function backoffDelayMs({
  policy,
  retry,
  random = Math.random
}: {
  policy: RetryPolicy;
  retry: number;
  random?: () => number;
}) {
  const ceiling = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** (retry - 1));
  return Math.round(ceiling * (HALF + random() * HALF));
}

/** Waits `ms`; false, at once, when `signal` is or gets aborted. */
export function sleep({ ms, signal }: { ms: number; signal?: AbortSignal | undefined }) {
  return new Promise<boolean>(resolve => {
    if (signal?.aborted === true) {
      resolve(false);
      return;
    }

    function onAbort() {
      clearTimeout(timer);
      resolve(false);
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Runs `attempt` until `judge` finds nothing to retry, the attempts run out, the server asks for too long a pause or
 * `signal` aborts; resolves with the last result. Nothing starts after an abort.
 */
export async function withRetry<T>({
  attempt,
  judge,
  policy,
  signal
}: {
  attempt: () => Promise<T>;
  judge: (result: T) => RetryVerdict | undefined;
  policy: RetryPolicy;
  signal?: AbortSignal | undefined;
}) {
  let result = await attempt();
  for (let retry = 1; retry < policy.attempts; retry += 1) {
    const verdict = judge(result);
    const asked = verdict?.retryAfterMs ?? 0;
    const isOver = verdict === undefined || asked > MAX_RETRY_AFTER_MS;
    if (isOver) {
      return result;
    }

    const pause = Math.max(
      asked,
      backoffDelayMs({
        policy,
        retry
      })
    );
    const isWaited = await sleep({
      ms: pause,
      signal
    });
    if (!isWaited) {
      return result;
    }

    result = await attempt();
  }
  return result;
}
