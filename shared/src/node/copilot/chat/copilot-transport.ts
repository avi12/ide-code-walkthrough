import type { ChatReply, ChatTransport } from "@/shared/src/agent-contract.ts";
import { ChatReplyType } from "@/shared/src/agent-contract.ts";
import { CANCELLED_MESSAGE } from "@/shared/src/agent/run/run-transcript.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { NetworkLoss } from "@/shared/src/net/network-failure.ts";
import { RETRY_POLICIES, withRetry } from "@/shared/src/net/retry.ts";
import type { AccessToken, AllowanceGate, CachedTokenSource } from "@/shared/src/node/copilot/auth/access.ts";
import { TokenResultKind } from "@/shared/src/node/copilot/auth/access.ts";
import type { HubOutcome } from "@/shared/src/node/copilot/hub/hub-protocol.ts";
import { HubOutcomeKind } from "@/shared/src/node/copilot/hub/hub-protocol.ts";
import type { PageChat } from "@/shared/src/node/copilot/page/page-chat.ts";

export const MICROSOFT_COPILOT_NAME = "Microsoft Copilot";

const ATTEMPTS = 2;
const TOKEN_REFUSED =
  "The Copilot hub refused the connection: the account's token was not accepted, or there is no network";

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
  /** Asks on copilot.com itself: where there is no token (any OS but Windows) or the hub refuses it. */
  readonly page: PageChat;
  readonly tokens: CachedTokenSource;
  readonly allowance: AllowanceGate;
  readonly formatTime?: (epochMilliseconds: number) => string;
}

function spentMessage({ options, resetAt }: { options: CopilotTransportOptions; resetAt: number | undefined }) {
  const format = options.formatTime ?? shortLocalTime;
  const until = resetAt === undefined ? " for now" : ` until ${format(resetAt)}`;
  return `${MICROSOFT_COPILOT_NAME}'s free daily allowance is used up${until}`;
}

/** Retries once with a fresh token; undefined when this route cannot reach Copilot. */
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
    if (result.kind === TokenResultKind.UNAVAILABLE) {
      return undefined;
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
  return undefined;
}

function hubReply({ options, outcome }: { options: CopilotTransportOptions; outcome: HubOutcome }) {
  const { allowance } = options;
  switch (outcome.kind) {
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
      return {
        type: ChatReplyType.FAILED,
        message: spentMessage({
          options,
          resetAt: outcome.resetAt
        })
      } satisfies ChatReply;
    case HubOutcomeKind.TOKEN_REFUSED:
      return {
        type: ChatReplyType.FAILED,
        message: TOKEN_REFUSED
      } satisfies ChatReply;
    case HubOutcomeKind.FAILED:
      return {
        type: ChatReplyType.FAILED,
        ...(outcome.network === undefined
          ? { message: outcome.reason }
          : {
              message: translate("error_connection_lost", MICROSOFT_COPILOT_NAME),
              network: outcome.network
            })
      } satisfies ChatReply;
    case HubOutcomeKind.CANCELLED:
      return {
        type: ChatReplyType.FAILED,
        message: CANCELLED_MESSAGE
      } satisfies ChatReply;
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
  const { page, allowance } = options;
  const spentUntil = allowance.spentUntil();
  if (spentUntil !== undefined) {
    return {
      type: ChatReplyType.FAILED,
      message: spentMessage({
        options,
        resetAt: spentUntil
      })
    } satisfies ChatReply;
  }

  const request = {
    prompt,
    signal
  };
  // Only a message that never went out is sent again
  const direct = await withRetry({
    attempt: () =>
      askWithToken({
        options,
        ...request
      }),
    judge(outcome) {
      const isUnsent = outcome?.kind === HubOutcomeKind.FAILED && outcome.network === NetworkLoss.UNSENT;
      return isUnsent ? {} : undefined;
    },
    policy: RETRY_POLICIES.request,
    signal
  });
  if (signal.aborted) {
    return hubReply({
      options,
      outcome: {
        kind: HubOutcomeKind.CANCELLED
      }
    });
  }

  return hubReply({
    options,
    outcome: direct ?? (await page(request))
  });
}

/** Sends one message: straight to the hub with the Windows account's token where there is one, else on the page. */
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
