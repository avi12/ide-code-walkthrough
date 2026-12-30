import type { ChatReply, ChatTransport } from "@/shared/src/agent-contract.ts";
import { ChatReplyType } from "@/shared/src/agent-contract.ts";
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

export interface CopilotTransportOptions {
  readonly chat: HubChat;
  /** Told when a message could not be sent because nobody is signed in. */
  readonly onSignedOut: () => void;
  readonly tokens: CachedTokenSource;
  readonly allowance: AllowanceGate;
  readonly formatTime?: (epochMilliseconds: number) => string;
}

function failedReply(message: string) {
  return {
    type: ChatReplyType.FAILED,
    message
  } satisfies ChatReply;
}

function spentReply({ options, resetAt }: { options: CopilotTransportOptions; resetAt: number | undefined }) {
  const format = options.formatTime ?? shortLocalTime;
  return failedReply(
    resetAt === undefined
      ? translate("copilot_allowance_spent")
      : translate("copilot_allowance_spent_until", format(resetAt))
  );
}

/** How a message ended: at the hub, or before it for want of an account. */
type Outcome = HubOutcome | Extract<TokenResult, { kind: typeof TokenResultKind.SIGNED_OUT }>;

/** Retries once with a fresh token. */
async function askWithToken({
  options,
  prompt,
  signal
}: {
  options: CopilotTransportOptions;
  prompt: string;
  signal: AbortSignal;
}) {
  const { chat, tokens } = options;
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

function replyOf({ options, outcome }: { options: CopilotTransportOptions; outcome: Outcome }) {
  const { allowance, onSignedOut } = options;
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
      return spentReply({
        options,
        resetAt: outcome.resetAt
      });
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

async function askCopilot({
  options,
  prompt,
  signal
}: {
  options: CopilotTransportOptions;
  prompt: string;
  signal: AbortSignal;
}) {
  const spentUntil = options.allowance.spentUntil();
  if (spentUntil !== undefined) {
    return spentReply({
      options,
      resetAt: spentUntil
    });
  }

  // Only a message that never went out is sent again
  const outcome = await withRetry({
    attempt: () =>
      askWithToken({
        options,
        prompt,
        signal
      }),
    judge(attempted) {
      const isUnsent = attempted.kind === HubOutcomeKind.FAILED && attempted.network === NetworkLoss.UNSENT;
      return isUnsent ? {} : undefined;
    },
    policy: RETRY_POLICIES.request,
    signal
  });
  if (signal.aborted) {
    return failedReply(CANCELLED_MESSAGE);
  }

  return replyOf({
    options,
    outcome
  });
}

/** Sends one message to the hub, with the token of the account the user signed in to. */
export function createCopilotTransport(options: CopilotTransportOptions) {
  return {
    ask: ({ prompt, signal }) =>
      askCopilot({
        options,
        prompt,
        signal
      })
  } satisfies ChatTransport;
}
