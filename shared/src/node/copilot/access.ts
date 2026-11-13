import { type Brand, brand } from "@/shared/src/brand.ts";

/** A Microsoft account access token. Never logged, shown or put in an error message. */
export type AccessToken = Brand<string, "AccessToken">;

export function accessToken(value: string) {
  return brand<AccessToken>(value);
}

export type TokenResult =
  | {
      readonly kind: "acquired";
      readonly token: AccessToken;
    }
  | {
      readonly kind: "unavailable";
      readonly reason: string;
    };

export interface AccessTokenSource {
  acquire(signal: AbortSignal): Promise<TokenResult>;
}

interface Minted {
  readonly token: AccessToken;
  readonly at: number;
}

/** Reuses a token for `lifetimeMs`, so a run's messages pay for the PowerShell helper once; `invalidate` drops it. */
export class CachedTokenSource implements AccessTokenSource {
  private minted: Minted | undefined;
  private pending: Promise<TokenResult> | undefined;

  constructor(
    private readonly source: AccessTokenSource,
    private readonly lifetimeMs: number,
    private readonly now: () => number = Date.now
  ) {}

  async acquire(signal: AbortSignal) {
    const now = this.now();
    const minted = this.minted;
    const isMintedTokenValid = minted !== undefined && now - minted.at < this.lifetimeMs;
    if (isMintedTokenValid) {
      return {
        kind: "acquired",
        token: minted.token
      } satisfies TokenResult;
    }

    this.pending ??= this.mint({
      signal,
      at: now
    });
    return this.pending;
  }

  invalidate() {
    this.minted = undefined;
  }

  private async mint({ signal, at }: { signal: AbortSignal; at: number }) {
    try {
      const result = await this.source.acquire(signal);
      this.minted =
        result.kind === "acquired"
          ? {
              token: result.token,
              at
            }
          : undefined;
      return result;
    } finally {
      this.pending = undefined;
    }
  }
}

const HOUR_MS = 3_600_000;

/** Remembers that the free daily allowance is spent, so no message is sent until it resets. */
export class AllowanceGate {
  private spentUntilMs: number | undefined;

  constructor(
    private readonly fallbackPauseMs: number = HOUR_MS,
    private readonly now: () => number = Date.now
  ) {}

  /** When the allowance resets (epoch milliseconds), while it is spent; undefined when messages may be sent. */
  spentUntil() {
    const until = this.spentUntilMs;
    const isBlocked = until !== undefined && this.now() < until;
    return isBlocked ? until : undefined;
  }

  /** `resetAt` undefined (the hub did not say) parks it for the fallback pause. */
  spend(resetAt: number | undefined) {
    this.spentUntilMs = resetAt ?? this.now() + this.fallbackPauseMs;
  }
}
