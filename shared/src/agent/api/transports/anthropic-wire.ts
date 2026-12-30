// The Anthropic Messages wire format as pure functions: build the request body, read the reply.
import { z } from "zod";

import type { ChatReply, Effort } from "@/shared/src/agent-contract.ts";
import { BuiltInAgentId, ChatReplyType } from "@/shared/src/agent-contract.ts";
import type { ApiKey } from "@/shared/src/agent/api/api-types.ts";
import { requireApiProvider, scrubKey } from "@/shared/src/agent/api/api-types.ts";
import { parseJson } from "@/shared/src/agent/tools/json.ts";
import type { ModelId } from "@/shared/src/model.ts";
import {
  anthropicMessageRequestSchema,
  anthropicMessageResponseSchema
} from "@/shared/src/walkthrough/contracts/agent-api.ts";
import type { AnthropicMessageRequest } from "@/shared/src/walkthrough/contracts/agent-api.ts";
import { checkValue } from "@/shared/src/walkthrough/model/check.ts";

import { failedReply } from "./chat-request.ts";
import { HttpStatus } from "./http.ts";

export const ANTHROPIC_MESSAGES_PATH = "v1/messages";

const ANSWER_TOKENS = 8192;

/** The extended thinking budget of each effort, in tokens. */
const THINKING_BUDGETS = {
  low: 2048,
  medium: 8192,
  high: 16_384,
  xhigh: 24_000,
  max: 32_000
} as const satisfies Record<Effort, number>;

export function anthropicRequestBody({
  model,
  effort,
  prompt
}: {
  model: ModelId | undefined;
  effort: Effort | undefined;
  prompt: string;
}) {
  const budget = effort && THINKING_BUDGETS[effort];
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
  } satisfies AnthropicMessageRequest;
}

/** Undefined when `body` is a valid request; otherwise why not. Covers the budget-below-max_tokens rule too. */
export function anthropicRequestProblem(body: AnthropicMessageRequest) {
  const result = checkValue({
    schema: anthropicMessageRequestSchema,
    value: body
  });
  if (!result.ok) {
    return result.error;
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
    case HttpStatus.UNAUTHORIZED:
    case HttpStatus.FORBIDDEN:
      return `The Anthropic API rejected the API key (HTTP ${status})`;
    case HttpStatus.TOO_MANY_REQUESTS:
      return `The Anthropic API rate limit was reached, try again shortly${suffix}`;
    case HttpStatus.OVERLOADED:
      return `The Anthropic API is overloaded, try again shortly${suffix}`;
    default:
      return `The Anthropic API failed (HTTP ${status})${suffix}`;
  }
}

function success(body: string) {
  const result = checkValue({
    schema: anthropicMessageResponseSchema,
    value: parseJson(body)
  });
  if (!result.ok) {
    return failedReply(`The Anthropic API sent an unexpected reply: ${result.error}`);
  }

  // Only the text blocks of a reply are its answer
  const text = result.value.content.map(block => (block.type === "text" ? (block.text ?? "") : "")).join("");
  return (
    text.trim() === ""
      ? failedReply("The Anthropic API replied with no text")
      : {
          type: ChatReplyType.ANSWERED,
          text,
          conversation: undefined
        }
  ) satisfies ChatReply;
}

/** Turns a finished HTTP exchange into a reply; `key` is scrubbed from any message that quotes the server. */
export function anthropicReply({ status, body, key }: { status: number; body: string; key: ApiKey | undefined }) {
  if (status === HttpStatus.OK) {
    return success(body);
  }

  return failedReply(
    scrubKey({
      text: failureMessage({
        status,
        body
      }),
      key
    })
  );
}
