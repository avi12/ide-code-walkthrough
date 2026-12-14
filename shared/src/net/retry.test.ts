import { afterEach, describe, expect, it, vi } from "vitest";

import { HttpMethod, send } from "@/shared/src/agent/api/transports/http.ts";

import { isRetryableStatus, isUnsentError, looksLikeNetworkLoss } from "./network-failure.ts";
import { backoffDelayMs, retryAfterMs, sleep, withRetry } from "./retry.ts";

const FAST = {
  attempts: 3,
  baseDelayMs: 1,
  maxDelayMs: 2
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** `fetch` that gives each of `outcomes` in turn: a status, or the error code of a connection that failed. */
function fakeFetch(outcomes: readonly (number | string)[]) {
  const fetched = vi.fn(() => {
    const next = outcomes[fetched.mock.calls.length - 1] ?? 200;
    return typeof next === "number"
      ? Promise.resolve(new Response("", { status: next }))
      : Promise.reject(
          new TypeError("fetch failed", {
            cause: {
              code: next
            }
          })
        );
  });
  vi.stubGlobal("fetch", fetched);
  return fetched;
}

function request({ method, signal }: { method: "GET" | "POST"; signal?: AbortSignal }) {
  return send({
    url: "https://example.test/",
    method,
    headers: {},
    timeoutMs: 1_000,
    retry: FAST,
    ...(signal === undefined ? {} : { signal })
  });
}

describe("the retry policy", () => {
  it("doubles the pause up to the cap, with jitter", () => {
    const policy = {
      attempts: 9,
      baseDelayMs: 100,
      maxDelayMs: 300
    };
    expect(
      [1, 2, 3].map(retry =>
        backoffDelayMs({
          policy,
          retry,
          random: () => 1
        })
      )
    ).toEqual([100, 200, 300]);
    expect(
      backoffDelayMs({
        policy,
        retry: 1,
        random: () => 0
      })
    ).toBe(50);
  });

  it("reads Retry-After in seconds and as a date", () => {
    expect(retryAfterMs({ header: "2" })).toBe(2_000);
    expect(
      retryAfterMs({
        header: "Thu, 01 Jan 1970 00:00:05 GMT",
        now: 0
      })
    ).toBe(5_000);
    expect(retryAfterMs({ header: null })).toBeUndefined();
    expect(retryAfterMs({ header: "soon" })).toBeUndefined();
  });

  it("stops after the attempts run out", async () => {
    const attempt = vi.fn(() => Promise.resolve(0));
    await withRetry({
      attempt,
      judge: () => ({}),
      policy: FAST
    });
    expect(attempt).toHaveBeenCalledTimes(3);
  });

  it("waits as long as the server asks, and not at all for too long a pause", async () => {
    vi.useFakeTimers();
    const attempt = vi.fn(() => Promise.resolve(0));
    const run = withRetry({
      attempt,
      judge: () => ({ retryAfterMs: 5_000 }),
      policy: {
        ...FAST,
        attempts: 2
      }
    });
    await vi.advanceTimersByTimeAsync(4_999);
    expect(attempt).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await run;
    expect(attempt).toHaveBeenCalledTimes(2);

    const refused = vi.fn(() => Promise.resolve(0));
    await withRetry({
      attempt: refused,
      judge: () => ({ retryAfterMs: 3_600_000 }),
      policy: FAST
    });
    expect(refused).toHaveBeenCalledTimes(1);
  });

  it("cuts a wait at once on abort and asks nothing more", async () => {
    const controller = new AbortController();
    const attempt = vi.fn(() => Promise.resolve(0));
    const run = withRetry({
      attempt,
      judge: () => ({}),
      policy: {
        attempts: 5,
        baseDelayMs: 60_000,
        maxDelayMs: 60_000
      },
      signal: controller.signal
    });
    await Promise.resolve();
    controller.abort();
    await run;
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(
      await sleep({
        ms: 60_000,
        signal: controller.signal
      })
    ).toBe(false);
  });

  it("never retries an auth or validation status", () => {
    for (const status of [400, 401, 403, 404, 422]) {
      expect(
        isRetryableStatus({
          status,
          isIdempotent: true
        })
      ).toBe(false);
    }
  });

  it("tells a connection never made from one that broke", () => {
    expect(
      isUnsentError(
        new TypeError("x", {
          cause: {
            code: "ENOTFOUND"
          }
        })
      )
    ).toBe(true);
    expect(
      isUnsentError(
        new TypeError("x", {
          cause: {
            code: "ECONNRESET"
          }
        })
      )
    ).toBe(false);
    expect(looksLikeNetworkLoss("API Error: Connection error.")).toBe(true);
    expect(looksLikeNetworkLoss("Invalid API key")).toBe(false);
  });
});

describe("send with retries", () => {
  it("resends a POST only when the server cannot have worked on it", async () => {
    for (const passing of ["ECONNREFUSED", 408, 429, 503]) {
      const fetched = fakeFetch([passing]);
      expect(await request({ method: HttpMethod.POST })).toMatchObject({ status: 200 });
      expect(fetched).toHaveBeenCalledTimes(2);
    }
    for (const maybeBilled of ["ECONNRESET", 504, 400, 401]) {
      const fetched = fakeFetch([maybeBilled]);
      await request({ method: HttpMethod.POST });
      expect(fetched).toHaveBeenCalledTimes(1);
    }
  });

  it("resends a GET after a drop", async () => {
    const fetched = fakeFetch(["ECONNRESET", 504]);
    expect(await request({ method: HttpMethod.GET })).toMatchObject({ status: 200 });
    expect(fetched).toHaveBeenCalledTimes(3);
  });

  it("sends nothing after a cancel", async () => {
    const controller = new AbortController();
    const fetched = vi.fn(() => {
      controller.abort();
      return Promise.reject(new TypeError("aborted"));
    });
    vi.stubGlobal("fetch", fetched);
    expect(
      await request({
        method: HttpMethod.GET,
        signal: controller.signal
      })
    ).toEqual({ kind: "cancelled" });
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});
