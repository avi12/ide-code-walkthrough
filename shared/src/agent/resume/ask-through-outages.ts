// One chat message that waits out a lost connection, so what the run has explored so far is not paid for again.
import type { ChatReply } from "@/shared/src/agent-contract.ts";
import { ChatReplyType } from "@/shared/src/agent-contract.ts";
import { NetworkLoss } from "@/shared/src/net/network-failure.ts";
import { backoffDelayMs, RETRY_POLICIES, sleep } from "@/shared/src/net/retry.ts";
import type { RetryPolicy } from "@/shared/src/net/retry.ts";

/** How often a message that may already have been answered (and billed) is sent again. */
export const MAX_RESENDS_AFTER_DROP = 2;

export async function askThroughOutages({
  ask,
  onWaiting,
  onResending,
  signal,
  policy = RETRY_POLICIES.offline
}: {
  ask: () => Promise<ChatReply>;
  onWaiting: () => void;
  onResending: () => void;
  signal: AbortSignal;
  policy?: RetryPolicy;
}) {
  let reply = await ask();
  let drops = 0;
  for (let retry = 1; reply.type === ChatReplyType.FAILED && reply.network !== undefined; retry += 1) {
    if (reply.network === NetworkLoss.DROPPED) {
      drops += 1;
    }

    const isOver = drops > MAX_RESENDS_AFTER_DROP || signal.aborted;
    if (isOver) {
      return reply;
    }

    onWaiting();
    const isWaited = await sleep({
      ms: backoffDelayMs({
        policy,
        retry
      }),
      signal
    });
    if (!isWaited) {
      return reply;
    }

    onResending();
    reply = await ask();
  }
  return reply;
}
