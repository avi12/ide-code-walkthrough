// The Anthropic Messages wire format as pure functions: build the request body, read the reply.
import { z } from "zod";

import type { ChatReply } from "@/shared/src/agent-contract.ts";
import { BuiltInAgentId, ChatReplyType, Effort } from "@/shared/src/agent-contract.ts";
import type { ApiKey } from "@/shared/src/agent/api/api-types.ts";
import { requireApiProvider, scrubKey } from "@/shared/src/agent/api/api-types.ts";
import { parseJson } from "@/shared/src/agent/tools/json.ts";
import type { ModelId } from "@/shared/src/model.ts";
import { anthropicMessageResponseSchema } from "@/shared/src/walkthrough/contracts/agent-api.ts";
import type { AnthropicMessageRequest } from "@/shared/src/walkthrough/contracts/agent-api.ts";
import { validate, violationSummary } from "@/shared/src/walkthrough/index.ts";
import { SchemaResultKind } from "@/shared/src/walkthrough/model/schemas.ts";

import { HTTP_STATUS } from "./http.ts";

export const ANTHROPIC_VERSION = "2023-06-01";
export const ANTHROPIC_MESSAGES_PATH = "v1/messages";

const ANSWER_TOKENS = 8192;

export type AnthropicBody = Readonly<Omit<AnthropicMessageRequest, "messages">> & {
  readonly messages: readonly AnthropicMessageRequest["messages"][number][];
};

const BUDGET_LOW_TOKENS = 2048;
const BUDGET_MEDIUM_TOKENS = 8192;
const BUDGET_HIGH_TOKENS = 16_384;
const BUDGET_XHIGH_TOKENS = 24_000;
const BUDGET_MAX_TOKENS = 32_000;

/** Extended thinking budget for `effort`; undefined means no thinking. */
export function thinkingBudget(effort: Effort | undefined) {
  switch (effort) {
    case undefined:
      return undefined;
    case Effort.LOW:
      return BUDGET_LOW_TOKENS;
    case Effort.MEDIUM:
      return BUDGET_MEDIUM_TOKENS;
    case Effort.HIGH:
      return BUDGET_HIGH_TOKENS;
    case Effort.XHIGH:
      return BUDGET_XHIGH_TOKENS;
    case Effort.MAX:
      return BUDGET_MAX_TOKENS;
  }
}

export function anthropicRequestBody({
  model,
  effort,
  prompt
}: {
  model: ModelId | undefined;
  effort: Effort | undefined;
  prompt: string;
}) {
  const budget = thinkingBudget(effort);
  const chosen = model ?? requireApiProvider(BuiltInAgentId.ANTHROPIC_API).defaultModel;
  return {
    model: chosen ?? "",
    max_tokens: ANSWER_TOKENS + (budget ?? 0),
    ...(budget === undefined
      ? {}
      : {
          thinking: {
            type: "enabled",
            budget_tokens: budget
          }
        }),
    messages: [
      {
        role: "user",
        content: prompt
      }
    ]
  } satisfies AnthropicBody;
}

/** Undefined when `body` is a valid request; otherwise why not. Covers the budget-below-max_tokens rule too. */
export function anthropicRequestProblem(body: AnthropicBody) {
  const result = validate({
    name: "anthropic-message-request",
    value: body
  });
  if (result.kind === SchemaResultKind.INVALID) {
    return violationSummary({ errors: result.errors });
  }

  const budget = body.thinking?.budget_tokens;
  const isBelowMaxTokens = budget === undefined || budget < body.max_tokens;
  return isBelowMaxTokens ? undefined : "thinking budget must be below max_tokens";
}

const errorBodySchema = z.object({ error: z.object({ message: z.string() }) });

function errorMessage(body: string) {
  return errorBodySchema.safeParse(parseJson(body)).data?.error.message;
}

function failureMessage({ status, body }: { status: number; body: string }) {
  const detail = errorMessage(body);
  const suffix = detail === undefined ? "" : `: ${detail}`;
  switch (status) {
    case HTTP_STATUS.UNAUTHORIZED:
    case HTTP_STATUS.FORBIDDEN:
      return `The Anthropic API rejected the API key (HTTP ${status})`;
    case HTTP_STATUS.TOO_MANY_REQUESTS:
      return `The Anthropic API rate limit was reached, try again shortly${suffix}`;
    case HTTP_STATUS.OVERLOADED:
      return `The Anthropic API is overloaded, try again shortly${suffix}`;
    default:
      return `The Anthropic API failed (HTTP ${status})${suffix}`;
  }
}

function success(body: string) {
  const root = parseJson(body);
  const result = validate({
    name: "anthropic-message-response",
    value: root
  });
  if (result.kind === SchemaResultKind.INVALID) {
    return {
      type: ChatReplyType.FAILED,
      message: `The Anthropic API sent an unexpected reply: ${violationSummary({ errors: result.errors })}`
    } satisfies ChatReply;
  }

  // Only the text blocks of a reply are its answer
  const { content } = anthropicMessageResponseSchema.parse(root);
  const text = content.map(block => (block.type === "text" ? (block.text ?? "") : "")).join("");
  return (
    text.trim() === ""
      ? {
          type: ChatReplyType.FAILED,
          message: "The Anthropic API replied with no text"
        }
      : {
          type: ChatReplyType.ANSWERED,
          text,
          conversation: undefined
        }
  ) satisfies ChatReply;
}

/** Turns a finished HTTP exchange into a reply; `key` is scrubbed from any message that quotes the server. */
export function anthropicReply({ status, body, key }: { status: number; body: string; key: ApiKey | undefined }) {
  if (status === HTTP_STATUS.OK) {
    return success(body);
  }

  return {
    type: ChatReplyType.FAILED,
    message: scrubKey({
      text: failureMessage({
        status,
        body
      }),
      key
    })
  } satisfies ChatReply;
}
