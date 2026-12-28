// A large download that survives a slow link: it fails only when nothing arrives for a while, and is tried again.
import { translate } from "@/shared/src/i18n/index.ts";
import { isRetryableStatus } from "@/shared/src/net/network-failure.ts";
import { RETRY_POLICIES, retryAfterMs, withRetry } from "@/shared/src/net/retry.ts";
import type { RetryPolicy, RetryVerdict } from "@/shared/src/net/retry.ts";
import { readChunks } from "@/shared/src/node/web-stream.ts";

const DOWNLOAD_IDLE_TIMEOUT_MS = 30_000;

type Download =
  | {
      readonly isDone: true;
      readonly bytes: Buffer;
    }
  | {
      readonly isDone: false;
      readonly reason: string;
      /** Absent when asking again cannot help. */
      readonly retry: RetryVerdict | undefined;
    };

async function attemptDownload({
  url,
  idleMs,
  signal
}: {
  url: string;
  idleMs: number;
  signal: AbortSignal | undefined;
}) {
  const controller = new AbortController();
  // A caller's stop ends the download at once, and is not tried again
  signal?.addEventListener("abort", () => controller.abort(), { once: true });
  let idle = setTimeout(() => controller.abort(), idleMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok || response.body === null) {
      const isPassing = isRetryableStatus({
        status: response.status,
        isIdempotent: true
      });
      return {
        isDone: false,
        reason: `${url} answered ${response.status}`,
        retry: isPassing ? { retryAfterMs: retryAfterMs({ header: response.headers.get("retry-after") }) } : undefined
      } satisfies Download;
    }

    const chunks: Uint8Array[] = [];
    for await (const chunk of readChunks(response.body)) {
      clearTimeout(idle);
      idle = setTimeout(() => controller.abort(), idleMs);
      chunks.push(chunk);
    }
    return {
      isDone: true,
      bytes: Buffer.concat(chunks)
    } satisfies Download;
  } catch {
    if (signal?.aborted === true) {
      return {
        isDone: false,
        reason: "cancelled",
        retry: undefined
      } satisfies Download;
    }

    return {
      isDone: false,
      reason: translate("error_unreachable", new URL(url).host),
      retry: {}
    } satisfies Download;
  } finally {
    clearTimeout(idle);
  }
}

export async function downloadBytes({
  url,
  policy = RETRY_POLICIES.request,
  idleMs = DOWNLOAD_IDLE_TIMEOUT_MS,
  signal
}: {
  url: string;
  policy?: RetryPolicy;
  idleMs?: number;
  /** Stops the download; it then throws. */
  signal?: AbortSignal | undefined;
}) {
  const download = await withRetry<Download>({
    attempt: () =>
      attemptDownload({
        url,
        idleMs,
        signal
      }),
    judge: result => (result.isDone ? undefined : result.retry),
    policy
  });
  if (!download.isDone) {
    throw new Error(download.reason);
  }

  return download.bytes;
}
