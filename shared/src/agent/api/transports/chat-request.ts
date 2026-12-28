// One chat message to a provider's API, and what its transport says when no reply came.
import type { ChatReply } from "@/shared/src/agent-contract.ts";
import { ChatReplyType } from "@/shared/src/agent-contract.ts";
import type { ApiConfig } from "@/shared/src/agent/api/api-types.ts";
import { resolveUrl } from "@/shared/src/agent/api/api-types.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { NetworkLoss } from "@/shared/src/net/network-failure.ts";
import { RETRY_POLICIES } from "@/shared/src/net/retry.ts";

import { authHeaders } from "./auth-headers.ts";
import type { HttpOutcome } from "./http.ts";
import { HTTP_TIMEOUTS_MS, HttpMethod, HttpOutcomeKind, send } from "./http.ts";

type Response = Extract<HttpOutcome, { readonly kind: typeof HttpOutcomeKind.RESPONSE }>;

export function failedReply(message: string) {
  return {
    type: ChatReplyType.FAILED,
    message
  } satisfies ChatReply;
}

/**
 * Posts `body` to the provider and reads the answer with `read`. A server on this machine that does not answer is not a
 * lost connection, so it is never waited for. A timeout is not either: the model may still be working, and sending
 * again would pay twice.
 */
export async function postChat({
  config: { provider, baseUrl, key },
  path,
  body,
  signal,
  service,
  unreachable,
  read
}: {
  config: ApiConfig;
  path: string;
  body: unknown;
  signal: AbortSignal;
  /** The provider as the failures name it. */
  service: string;
  /** The words for a server that cannot be reached. */
  unreachable: string;
  read: (response: Response) => ChatReply;
}) {
  const { isLocal } = provider;
  const outcome = await send({
    url: resolveUrl({
      base: baseUrl,
      path
    }),
    method: HttpMethod.POST,
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      ...authHeaders({
        protocol: provider.protocol,
        key
      })
    },
    body: JSON.stringify(body),
    timeoutMs: HTTP_TIMEOUTS_MS.chatReply,
    signal,
    // A local server that is not running will not be running in a second either
    ...(isLocal ? {} : { retry: RETRY_POLICIES.request })
  });
  switch (outcome.kind) {
    case HttpOutcomeKind.RESPONSE:
      return read(outcome);
    case HttpOutcomeKind.CANCELLED:
      return failedReply("The request was cancelled");
    case HttpOutcomeKind.TIMEOUT:
      return failedReply(translate("error_timed_out", service));
    case HttpOutcomeKind.UNREACHABLE:
      return {
        ...failedReply(unreachable),
        ...(isLocal ? {} : { network: NetworkLoss.UNSENT })
      } satisfies ChatReply;
    case HttpOutcomeKind.DROPPED:
      return {
        ...failedReply(translate("error_connection_lost", service)),
        ...(isLocal ? {} : { network: NetworkLoss.DROPPED })
      } satisfies ChatReply;
  }
}
