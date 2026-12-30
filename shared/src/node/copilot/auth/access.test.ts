import { describe, expect, it } from "vitest";

import type { TokenResult } from "./access.ts";
import { accessToken, createAllowanceGate, createCachedTokenSource } from "./access.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const signal = new AbortController().signal;

describe("CachedTokenSource", () => {
  it("reuses a token while fresh, mints again after its lifetime or when invalidated", async () => {
    let now = Date.parse("2026-11-10T10:00:00Z");
    let minted = 0;
    const tokens = createCachedTokenSource({
      source: {
        acquire: () =>
          Promise.resolve<TokenResult>({
            kind: "acquired",
            token: accessToken(`t${++minted}`)
          })
      },
      lifetimeMs: 20 * MINUTE,
      now: () => now
    });
    expect(await tokens.acquire(signal)).toEqual({
      kind: "acquired",
      token: "t1"
    });
    now += 19 * MINUTE;
    expect(await tokens.acquire(signal)).toEqual({
      kind: "acquired",
      token: "t1"
    });
    now += 2 * MINUTE;
    expect(await tokens.acquire(signal)).toEqual({
      kind: "acquired",
      token: "t2"
    });
    tokens.invalidate();
    expect(await tokens.acquire(signal)).toEqual({
      kind: "acquired",
      token: "t3"
    });
  });

  it("does not cache an unavailable token", async () => {
    let calls = 0;
    const tokens = createCachedTokenSource({
      source: {
        acquire: () =>
          Promise.resolve<TokenResult>({
            kind: "unavailable",
            reason: `no account ${++calls}`
          })
      },
      lifetimeMs: HOUR
    });
    await tokens.acquire(signal);
    expect(await tokens.acquire(signal)).toEqual({
      kind: "unavailable",
      reason: "no account 2"
    });
  });

  it("mints once for concurrent callers", async () => {
    let calls = 0;
    const tokens = createCachedTokenSource({
      source: {
        async acquire() {
          calls += 1;
          await Promise.resolve();
          return {
            kind: "acquired",
            token: accessToken("t")
          };
        }
      },
      lifetimeMs: HOUR
    });
    await Promise.all([tokens.acquire(signal), tokens.acquire(signal)]);
    expect(calls).toBe(1);
  });

  it("asks again for a message whose token was being asked by one that was stopped", async () => {
    const tokens = createCachedTokenSource({
      source: {
        async acquire(asked) {
          await Promise.resolve();
          return asked.aborted
            ? {
                kind: "unavailable",
                reason: "stopped"
              }
            : {
                kind: "acquired",
                token: accessToken("t")
              };
        }
      },
      lifetimeMs: HOUR
    });
    const stopped = new AbortController();
    const first = tokens.acquire(stopped.signal);
    const second = tokens.acquire(signal);
    stopped.abort();
    expect(await first).toMatchObject({ kind: "unavailable" });
    expect(await second).toMatchObject({ kind: "acquired" });
  });
});

describe("AllowanceGate", () => {
  it("blocks until the reset, then falls back to a pause when the hub names none", () => {
    let now = Date.parse("2026-11-10T10:00:00Z");
    const gate = createAllowanceGate(() => now);
    expect(gate.spentUntil()).toBeUndefined();
    const reset = now + 14 * HOUR;
    gate.spend(reset);
    expect(gate.spentUntil()).toBe(reset);
    now = reset;
    expect(gate.spentUntil()).toBeUndefined();
    gate.spend(undefined);
    expect(gate.spentUntil()).toBe(now + HOUR);
  });
});
