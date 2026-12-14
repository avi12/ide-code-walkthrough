// What a chat transport says when no reply came, and whether the message is worth sending again later.
import type { ChatReply } from "@/shared/src/agent-contract.ts";
import { ChatReplyType } from "@/shared/src/agent-contract.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { NetworkLoss } from "@/shared/src/net/network-failure.ts";

import type { HttpOutcome } from "./http.ts";
import { HttpOutcomeKind } from "./http.ts";

type NoResponse = Exclude<HttpOutcome["kind"], typeof HttpOutcomeKind.RESPONSE | typeof HttpOutcomeKind.CANCELLED>;

/**
 * A server on this machine that does not answer is not a lost connection, so it is never waited for. A timeout is not
 * either: the model may still be working, and sending again would pay twice.
 */
export function noReply({
  kind,
  service,
  unreachable,
  isLocal
}: {
  kind: NoResponse;
  service: string;
  /** Words for a server that cannot be reached, where there are better ones than the usual. */
  unreachable?: string;
  isLocal: boolean;
}) {
  const failed = { type: ChatReplyType.FAILED } as const;
  switch (kind) {
    case HttpOutcomeKind.TIMEOUT:
      return {
        ...failed,
        message: translate("error_timed_out", service)
      } satisfies ChatReply;
    case HttpOutcomeKind.UNREACHABLE:
      return {
        ...failed,
        message: unreachable ?? translate("error_unreachable", service),
        ...(isLocal ? {} : { network: NetworkLoss.UNSENT })
      } satisfies ChatReply;
    case HttpOutcomeKind.DROPPED:
      return {
        ...failed,
        message: translate("error_connection_lost", service),
        ...(isLocal ? {} : { network: NetworkLoss.DROPPED })
      } satisfies ChatReply;
  }
}
