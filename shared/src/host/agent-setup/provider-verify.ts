// Verify on a provider's row: asks the provider for its models with the saved key and address, which proves both
// without spending a request on a reply.
import type { ApiProvider } from "@/shared/src/agent/api/api-types.ts";
import { apiKeyOrUndefined, baseUrlOrUndefined } from "@/shared/src/agent/api/api-types.ts";
import { discoverModels, DiscoveryResultKind } from "@/shared/src/agent/api/discovery/model-discovery.ts";
import { translate } from "@/shared/src/i18n/index.ts";

/** What a check came to: whether the provider answered, and the words the row shows. */
export interface VerifyResult {
  readonly isOk: boolean;
  readonly message: string;
}

/**
 * Checks `provider` at the address typed for it (or its own) with `key`.
 *
 * @param options - The provider, the address typed for it, if any, and its saved key, if any.
 * @returns Whether it answered, in words for the row.
 * @example
 *   const result = await verifyProvider({ provider, address: undefined, key });
 *   result.isOk;
 */
export async function verifyProvider({
  provider,
  address,
  key
}: {
  provider: ApiProvider;
  address: string | undefined;
  key: string | undefined;
}) {
  const baseUrl = baseUrlOrUndefined(address) ?? provider.defaultBaseUrl;
  if (baseUrl === undefined) {
    return {
      isOk: false,
      message: translate("jb_verify_no_address")
    } satisfies VerifyResult;
  }

  const result = await discoverModels({
    provider,
    baseUrl,
    key: apiKeyOrUndefined(key)
  });
  if (result.kind !== DiscoveryResultKind.FOUND) {
    return {
      isOk: false,
      message: result.reason
    } satisfies VerifyResult;
  }

  return {
    isOk: true,
    message: translate("jb_verify_ok", String(result.models.length))
  } satisfies VerifyResult;
}
