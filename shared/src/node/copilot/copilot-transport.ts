import type { ChatReply, ChatTransport } from "@/shared/src/agent-contract.ts";
import { CANCELLED_MESSAGE } from "@/shared/src/agent/run-transcript.ts";

import type { AccessToken, AllowanceGate, CachedTokenSource } from "./access.ts";
import type { HubOutcome } from "./hub-protocol.ts";

export const MICROSOFT_COPILOT_NAME = "Microsoft Copilot";

const ATTEMPTS = 2;
const SIGN_IN = `${MICROSOFT_COPILOT_NAME} needs the personal Microsoft account Windows is signed in to, and Git for Windows: `;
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
  readonly tokens: CachedTokenSource;
  readonly allowance: AllowanceGate;
  readonly formatTime?: (epochMilliseconds: number) => string;
}

/** Sends one message through the hub: skips it while the allowance is spent, retries once with a fresh token. */
export class MicrosoftCopilotTransport implements ChatTransport {
  constructor(private readonly options: CopilotTransportOptions) {}

  async ask({ prompt, signal }: { prompt: string; signal: AbortSignal }) {
    const { chat, tokens, allowance } = this.options;
    const spentUntil = allowance.spentUntil();
    if (spentUntil !== undefined) {
      return {
        type: "failed",
        message: this.spent(spentUntil)
      } satisfies ChatReply;
    }

    for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
      const result = await tokens.acquire(signal);
      if (result.kind === "unavailable") {
        return {
          type: "failed",
          message: SIGN_IN + result.reason
        } satisfies ChatReply;
      }

      const outcome = await chat({
        token: result.token,
        prompt,
        signal
      });
      switch (outcome.kind) {
        case "answered":
          if (outcome.remainingAllowance === 0) {
            allowance.spend(undefined);
          }

          return {
            type: "answered",
            text: outcome.text,
            conversation: outcome.conversation
          } satisfies ChatReply;
        case "allowance-spent":
          allowance.spend(outcome.resetAt);
          return {
            type: "failed",
            message: this.spent(outcome.resetAt)
          } satisfies ChatReply;
        case "token-refused":
          tokens.invalidate();
          break;
        case "failed":
          return {
            type: "failed",
            message: outcome.reason
          } satisfies ChatReply;
        case "cancelled":
          return {
            type: "failed",
            message: CANCELLED_MESSAGE
          } satisfies ChatReply;
      }
    }
    return {
      type: "failed",
      message: TOKEN_REFUSED
    } satisfies ChatReply;
  }

  private spent(resetAt: number | undefined) {
    const format = this.options.formatTime ?? shortLocalTime;
    const until = resetAt === undefined ? " for now" : ` until ${format(resetAt)}`;
    return `${MICROSOFT_COPILOT_NAME}'s free daily allowance (50 messages) is used up${until}`;
  }
}
