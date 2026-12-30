import type { ChatReply, ChatTransport } from "@/shared/src/agent-contract.ts";
import { ChatReplyType } from "@/shared/src/agent-contract.ts";
import { failedReply } from "@/shared/src/agent/api/transports/chat-request.ts";
import { CANCELLED_MESSAGE } from "@/shared/src/agent/run/run-transcript.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { NetworkLoss } from "@/shared/src/net/network-failure.ts";
import { RETRY_POLICIES, withRetry } from "@/shared/src/net/retry.ts";
import type {
  AccessToken,
  AllowanceGate,
  CachedTokenSource,
  TokenResult
} from "@/shared/src/node/copilot/auth/access.ts";
import { TokenResultKind } from "@/shared/src/node/copilot/auth/access.ts";
import type { HubOutcome } from "@/shared/src/node/copilot/hub/hub-protocol.ts";
import { HubOutcomeKind, MICROSOFT_COPILOT_NAME } from "@/shared/src/node/copilot/hub/hub-protocol.ts";

const ATTEMPTS = 2;

/** One message through the hub, as `chatOnHub` or a fake. */
export type HubChat = (request: { token: AccessToken; prompt: string; signal: AbortSignal }) => Promise<HubOutcome>;

function shortLocalTime(epochMilliseconds: number) {
  return new Date(epochMilliseconds).toLocaleString(undefined, {
    dateStyle: "short",
    timeStyle: "short"
  });
}

/** How a message ended: at the hub, or before it for want of an account. */
type Outcome = HubOutcome | Extract<TokenResult, { kind: typeof TokenResultKind.SIGNED_OUT }>;

/** Sends one message to the hub, with the token of the account the user signed in to. */
export function createCopilotTransport({
  chat,
  onSignedOut,
  tokens,
  allowance,
  formatTime = shortLocalTime
}: {
  chat: HubChat;
  /** Told when a message could not be sent because nobody is signed in. */
  onSignedOut: () => void;
  tokens: CachedTokenSource;
  allowance: AllowanceGate;
  formatTime?: (epochMilliseconds: number) => string;
}) {
  function spentReply(resetAt: number | undefined) {
    return failedReply(
      resetAt === undefined
        ? translate("copilot_allowance_spent")
        : translate("copilot_allowance_spent_until", formatTime(resetAt))
    );
  }

  /** Retries once with a fresh token. */
  async function askWithToken({ prompt, signal }: Parameters<ChatTransport["ask"]>[0]) {
    for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
      const result = await tokens.acquire(signal);
      if (result.kind === TokenResultKind.SIGNED_OUT) {
        return result;
      }

      if (result.kind === TokenResultKind.UNAVAILABLE) {
        return {
          ...result,
          kind: HubOutcomeKind.FAILED
        } satisfies Outcome;
      }

      const outcome = await chat({
        token: result.token,
        prompt,
        signal
      });
      if (outcome.kind !== HubOutcomeKind.TOKEN_REFUSED) {
        return outcome;
      }

      tokens.invalidate();
    }
    return { kind: HubOutcomeKind.TOKEN_REFUSED } satisfies Outcome;
  }

  function replyOf(outcome: Outcome) {
    switch (outcome.kind) {
      case TokenResultKind.SIGNED_OUT:
        onSignedOut();
        return failedReply(translate("copilot_signed_out"));
      case HubOutcomeKind.ANSWERED:
        if (outcome.remainingAllowance === 0) {
          allowance.spend(undefined);
        }

        return {
          type: ChatReplyType.ANSWERED,
          text: outcome.text,
          conversation: outcome.conversation
        } satisfies ChatReply;
      case HubOutcomeKind.ALLOWANCE_SPENT:
        allowance.spend(outcome.resetAt);
        return spentReply(outcome.resetAt);
      case HubOutcomeKind.TOKEN_REFUSED:
        return failedReply(translate("copilot_token_refused"));
      case HubOutcomeKind.FAILED:
        return outcome.network === undefined
          ? failedReply(outcome.reason)
          : ({
              ...failedReply(translate("error_connection_lost", MICROSOFT_COPILOT_NAME)),
              network: outcome.network
            } satisfies ChatReply);
      case HubOutcomeKind.CANCELLED:
        return failedReply(CANCELLED_MESSAGE);
    }
  }

  return {
    async ask(request) {
      const spentUntil = allowance.spentUntil();
      if (spentUntil !== undefined) {
        return spentReply(spentUntil);
      }

      const { signal } = request;
      // Only a message that never went out is sent again
      const outcome = await withRetry({
        attempt: () => askWithToken(request),
        judge(attempted) {
          const isUnsent = attempted.kind === HubOutcomeKind.FAILED && attempted.network === NetworkLoss.UNSENT;
          return isUnsent ? {} : undefined;
        },
        policy: RETRY_POLICIES.request,
        signal
      });
      return signal.aborted ? failedReply(CANCELLED_MESSAGE) : replyOf(outcome);
    }
  } satisfies ChatTransport;
}
