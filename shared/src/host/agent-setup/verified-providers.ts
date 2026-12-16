// The API providers the agent drop-down offers: those whose key the provider has accepted.
import type { ApiProvider } from "@/shared/src/agent/api/api-types.ts";
import { verifyProvider } from "@/shared/src/host/agent-setup/provider-verify.ts";

/** What a provider is checked with; a change to either checks it again. */
interface ProviderAccess {
  readonly provider: ApiProvider;
  readonly address: string | undefined;
  readonly key: string;
}

/**
 * Remembers which keys their provider accepted, so the drop-down asks the provider once per key and address. A key
 * that failed is asked about again next time, so one that failed only for want of a network still shows up later.
 *
 * @example
 *   const verified = createVerifiedProviders();
 *   const isOffered = await verified.isAccepted({ provider, address: undefined, key });
 */
export function createVerifiedProviders(verify: typeof verifyProvider = verifyProvider) {
  const checks = new Map<string, Promise<boolean>>();

  return {
    async isAccepted({ provider, address, key }: ProviderAccess) {
      const name = JSON.stringify([provider.id, address ?? "", key]);
      const known = checks.get(name);
      if (known !== undefined) {
        return known;
      }

      const check = verify({
        provider,
        address,
        key
      }).then(
        result => result.isOk,
        () => false
      );
      checks.set(name, check);
      const isOk = await check;
      if (!isOk) {
        checks.delete(name);
      }

      return isOk;
    }
  };
}

/** The accepted keys: what `createVerifiedProviders` returns. */
export type VerifiedProviders = ReturnType<typeof createVerifiedProviders>;
