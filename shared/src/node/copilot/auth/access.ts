import { z } from "zod";

import { brand } from "@/shared/src/brand.ts";
import type { NetworkLoss } from "@/shared/src/net/network-failure.ts";
import { HOUR_MS } from "@/shared/src/node/files/json-file.ts";

/** A Microsoft account access token. Never logged, shown or put in an error message. */
export const accessTokenSchema = z.string().brand<"AccessToken">();
export type AccessToken = z.infer<typeof accessTokenSchema>;

export function accessToken(value: string) {
  return brand<AccessToken>(value);
}

export const TokenResultKind = {
  ACQUIRED: "acquired",
  SIGNED_OUT: "signedOut",
  UNAVAILABLE: "unavailable"
} as const;

export type TokenResult =
  | {
      readonly kind: typeof TokenResultKind.ACQUIRED;
      readonly token: AccessToken;
    }
  /** Only the user can change that: nothing signs in by itself. */
  | { readonly kind: typeof TokenResultKind.SIGNED_OUT }
  | {
      readonly kind: typeof TokenResultKind.UNAVAILABLE;
      readonly reason: string;
      /** Set when the network failed, rather than the sign-in. */
      readonly network?: NetworkLoss | undefined;
    };

export interface AccessTokenSource {
  acquire(signal: AbortSignal): Promise<TokenResult>;
}

interface Minted {
  readonly token: AccessToken;
  readonly at: number;
}

/** Reuses a token for `lifetimeMs`, so a run's messages ask Microsoft's server once; `invalidate` drops it. */
export function createCachedTokenSource({
  source,
  lifetimeMs,
  now = Date.now
}: {
  source: AccessTokenSource;
  lifetimeMs: number;
  now?: () => number;
}) {
  let minted: Minted | undefined;
  let pending: Promise<TokenResult> | undefined;

  async function mint({ signal, at }: { signal: AbortSignal; at: number }) {
    try {
      const result = await source.acquire(signal);
      minted =
        result.kind === TokenResultKind.ACQUIRED
          ? {
              token: result.token,
              at
            }
          : undefined;
      return result;
    } finally {
      pending = undefined;
    }
  }

  return {
    async acquire(signal: AbortSignal) {
      const nowMs = now();
      const isMintedTokenValid = minted !== undefined && nowMs - minted.at < lifetimeMs;
      if (minted !== undefined && isMintedTokenValid) {
        return {
          kind: TokenResultKind.ACQUIRED,
          token: minted.token
        } satisfies TokenResult;
      }

      pending ??= mint({
        signal,
        at: nowMs
      });
      return pending;
    },
    invalidate() {
      minted = undefined;
    }
  } satisfies AccessTokenSource & { invalidate: () => void };
}

/** A token cache made by `createCachedTokenSource`. */
export type CachedTokenSource = ReturnType<typeof createCachedTokenSource>;

/** Remembers that the free daily allowance is spent, so no message is sent until it resets. */
export function createAllowanceGate({
  fallbackPauseMs = HOUR_MS,
  now = Date.now
}: {
  fallbackPauseMs?: number;
  now?: () => number;
} = {}) {
  let spentUntilMs: number | undefined;
  return {
    /** When the allowance resets (epoch milliseconds), while it is spent; undefined when messages may be sent. */
    spentUntil() {
      const until = spentUntilMs;
      const isBlocked = until !== undefined && now() < until;
      return isBlocked ? until : undefined;
    },
    /** `resetAt` undefined (the hub did not say) parks it for the fallback pause. */
    spend(resetAt: number | undefined) {
      spentUntilMs = resetAt ?? now() + fallbackPauseMs;
    }
  };
}

/** An allowance gate made by `createAllowanceGate`. */
export type AllowanceGate = ReturnType<typeof createAllowanceGate>;
