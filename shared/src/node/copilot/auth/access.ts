import { brand } from "@/shared/src/brand.ts";
import type { Brand } from "@/shared/src/brand.ts";
import type { NetworkLoss } from "@/shared/src/net/network-failure.ts";
import { HOUR_MS } from "@/shared/src/node/files/json-file.ts";

/** A Microsoft account access token. Never logged, shown or put in an error message. */
export type AccessToken = Brand<string, "AccessToken">;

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
  let minted:
    | {
        readonly result: TokenResult;
        readonly startedAt: number;
      }
    | undefined;
  let pending:
    | {
        readonly signal: AbortSignal;
        readonly result: Promise<TokenResult>;
      }
    | undefined;

  async function mint({ signal, startedAt }: { signal: AbortSignal; startedAt: number }) {
    try {
      const result = await source.acquire(signal);
      minted =
        result.kind === TokenResultKind.ACQUIRED
          ? {
              result,
              startedAt
            }
          : undefined;
      return result;
    } finally {
      pending = undefined;
    }
  }

  return {
    async acquire(signal: AbortSignal) {
      const startedAt = now();
      const kept = minted;
      const isFresh = kept !== undefined && startedAt - kept.startedAt < lifetimeMs;
      if (isFresh) {
        return kept.result;
      }

      const request = {
        signal,
        startedAt
      };
      pending ??= {
        signal,
        result: mint(request)
      };
      const asking = pending;
      const result = await asking.result;
      // The message that asked was stopped, and its token with it: this one still wants it
      const isStoppedByAnother = asking.signal.aborted && !signal.aborted;
      return isStoppedByAnother ? mint(request) : result;
    },
    invalidate() {
      minted = undefined;
    }
  } satisfies AccessTokenSource & { invalidate: () => void };
}

/** A token cache made by `createCachedTokenSource`. */
export type CachedTokenSource = ReturnType<typeof createCachedTokenSource>;

/** Remembers that the free daily allowance is spent, so no message is sent until it resets. */
export function createAllowanceGate(now: () => number = Date.now) {
  let spentUntilMs: number | undefined;
  return {
    /** When the allowance resets (epoch milliseconds), while it is spent; undefined when messages may be sent. */
    spentUntil() {
      const until = spentUntilMs;
      const isBlocked = until !== undefined && now() < until;
      return isBlocked ? until : undefined;
    },
    /** `resetAt` undefined (the hub did not say) parks it for an hour. */
    spend(resetAt: number | undefined) {
      spentUntilMs = resetAt ?? now() + HOUR_MS;
    }
  };
}

/** An allowance gate made by `createAllowanceGate`. */
export type AllowanceGate = ReturnType<typeof createAllowanceGate>;
