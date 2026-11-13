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

/** Extended thinking budget for `effort`; undefined means no thinking. */
export function thinkingBudget(effort: Effort | undefined): number | undefined {
  switch (effort) {
    case undefined:
      return undefined;
    case "low":
      return 2048;
    case "medium":
      return 8192;
    case "high":
      return 16384;
    case "xhigh":
      return 24000;
    case "max":
      return 32000;
  }
}

export function anthropicRequestBody(
  model: ModelId | undefined,
  effort: Effort | undefined,
  prompt: string
): AnthropicBody {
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
  };
}

/** Undefined when `body` is a valid request; otherwise why not. Covers the budget-below-max_tokens rule too. */
export function anthropicRequestProblem(body: AnthropicBody): string | undefined {
  const result = validate("anthropic-message-request", body);
  if (result.kind === "invalid") {
    return violationSummary(result.errors);
  }

  const budget = body.thinking?.budget_tokens;
  const isBelowMaxTokens = budget === undefined || budget < body.max_tokens;
  return isBelowMaxTokens ? undefined : "thinking budget must be below max_tokens";
}

function errorMessage(body: string): string | undefined {
  const root = parseJson(body);
  const error = isRecord(root) ? root["error"] : undefined;
  const message = isRecord(error) ? error["message"] : undefined;
  return typeof message === "string" ? message : undefined;
}

function failureMessage(status: number, body: string): string {
  const detail = errorMessage(body);
  const suffix = detail === undefined ? "" : `: ${detail}`;
  switch (status) {
    case HTTP_STATUS.unauthorized:
    case HTTP_STATUS.forbidden:
      return `The Anthropic API rejected the API key (HTTP ${status})`;
    case HTTP_STATUS.tooManyRequests:
      return `The Anthropic API rate limit was reached, try again shortly${suffix}`;
    case HTTP_STATUS.overloaded:
      return `The Anthropic API is overloaded, try again shortly${suffix}`;
    default:
      return `The Anthropic API failed (HTTP ${status})${suffix}`;
  }
}

function success(body: string): ChatReply {
  const root = parseJson(body);
  const result = validate("anthropic-message-response", root);
  if (result.kind === "invalid") {
    return {
      type: "failed",
      message: `The Anthropic API sent an unexpected reply: ${violationSummary(result.errors)}`
    };
  }

  const blocks = isRecord(root) && Array.isArray(root["content"]) ? root["content"] : [];
  const text = blocks
    .flatMap((block: unknown) =>
      isRecord(block) && block["type"] === "text" && typeof block["text"] === "string" ? [block["text"]] : []
    )
    .join("");
  return text.trim() === ""
    ? {
        type: "failed",
        message: "The Anthropic API replied with no text"
      }
    : {
        type: "answered",
        text,
        conversation: undefined
      };
}

/** Turns a finished HTTP exchange into a reply; `key` is scrubbed from any message that quotes the server. */
export function anthropicReply(status: number, body: string, key: ApiKey | undefined): ChatReply {
  if (status === HTTP_STATUS.ok) {
    return success(body);
  }

  return {
    type: "failed",
    message: scrubKey(failureMessage(status, body), key)
  };
}
