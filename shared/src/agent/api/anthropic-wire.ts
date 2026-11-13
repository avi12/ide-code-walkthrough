// The Anthropic Messages wire format as pure functions: build the request body, read the reply.
import type { ChatReply } from "@/shared/src/agent-contract.ts";
import type { Effort } from "@/shared/src/agent-contract.ts";
import { parseJson } from "@/shared/src/agent/json.ts";
import type { ModelId } from "@/shared/src/model.ts";
import { isRecord, validate, violationSummary } from "@/shared/src/walkthrough/index.ts";

import type { ApiKey } from "./api-types.ts";
import { requireApiProvider, scrubKey } from "./api-types.ts";
import { HTTP_STATUS } from "./http.ts";

export const ANTHROPIC_VERSION = "2023-06-01";
export const ANTHROPIC_MESSAGES_PATH = "v1/messages";

const ANSWER_TOKENS = 8192;

export interface AnthropicBody {
  readonly model: string;
  readonly max_tokens: number;
  readonly thinking?: {
    readonly type: "enabled";
    readonly budget_tokens: number;
  };
  readonly messages: readonly {
    readonly role: "user";
    readonly content: string;
  }[];
}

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
    case "low":
      return BUDGET_LOW_TOKENS;
    case "medium":
      return BUDGET_MEDIUM_TOKENS;
    case "high":
      return BUDGET_HIGH_TOKENS;
    case "xhigh":
      return BUDGET_XHIGH_TOKENS;
    case "max":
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
  const chosen = model ?? requireApiProvider("anthropic-api").defaultModel;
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
  if (result.kind === "invalid") {
    return violationSummary({ errors: result.errors });
  }

  const budget = body.thinking?.budget_tokens;
  const isBelowMaxTokens = budget === undefined || budget < body.max_tokens;
  return isBelowMaxTokens ? undefined : "thinking budget must be below max_tokens";
}

function errorMessage(body: string) {
  const root = parseJson(body);
  const error = isRecord(root) ? root["error"] : undefined;
  const message = isRecord(error) ? error["message"] : undefined;
  return typeof message === "string" ? message : undefined;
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
  if (result.kind === "invalid") {
    return {
      type: "failed",
      message: `The Anthropic API sent an unexpected reply: ${violationSummary({ errors: result.errors })}`
    } satisfies ChatReply;
  }

  const content = isRecord(root) ? root["content"] : undefined;
  const blocks = Array.isArray(content) ? content : [];
  const text = blocks
    .flatMap((block: unknown) => {
      const isTextBlock = isRecord(block) && block["type"] === "text" && typeof block["text"] === "string";
      return isTextBlock ? [block["text"]] : [];
    })
    .join("");
  return (
    text.trim() === ""
      ? {
          type: "failed",
          message: "The Anthropic API replied with no text"
        }
      : {
          type: "answered",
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
    type: "failed",
    message: scrubKey({
      text: failureMessage({
        status,
        body
      }),
      key
    })
  } satisfies ChatReply;
}
