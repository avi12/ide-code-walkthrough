// How each protocol carries an API key: every request to a provider (a chat, a model list) builds its key headers here.
import type { ApiKey } from "@/shared/src/agent/api/api-types.ts";
import { ApiProtocol } from "@/shared/src/agent/api/api-types.ts";

import { ANTHROPIC_VERSION } from "./anthropic-wire.ts";

/**
 * The headers that carry `key` for a provider that speaks `protocol`; none without a key.
 *
 * @param options - The provider's protocol and its key, if any.
 * @returns The headers to add to a request.
 * @example
 *   const headers = authHeaders({ protocol: ApiProtocol.ANTHROPIC_MESSAGES, key });
 *   headers["x-api-key"];
 */
export function authHeaders({ protocol, key }: { protocol: ApiProtocol; key: ApiKey | undefined }) {
  if (key === undefined) {
    return {} satisfies Record<string, string>;
  }

  if (protocol === ApiProtocol.ANTHROPIC_MESSAGES) {
    return {
      "x-api-key": key,
      "anthropic-version": ANTHROPIC_VERSION
    } satisfies Record<string, string>;
  }

  return { authorization: `Bearer ${key}` } satisfies Record<string, string>;
}
