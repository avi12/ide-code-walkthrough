import type { ChatReply, ChatTransport } from "@/shared/src/agent-contract.ts";

import {
  ANTHROPIC_MESSAGES_PATH,
  ANTHROPIC_VERSION,
  anthropicReply,
  anthropicRequestBody,
  anthropicRequestProblem
} from "./anthropic-wire.ts";
import type { ApiConfig } from "./api-types.ts";
import { resolveUrl } from "./api-types.ts";
import type { HttpOutcome } from "./http.ts";
import { HTTP_TIMEOUTS_MS, send } from "./http.ts";

const NAME = "the Anthropic API";

function outcomeReply({ outcome, config }: { outcome: HttpOutcome; config: ApiConfig }) {
  switch (outcome.kind) {
    case "response":
      return anthropicReply({
        status: outcome.status,
        body: outcome.body,
        key: config.key
      });
    case "timeout":
      return {
        type: "failed",
        message: `The request to ${NAME} timed out`
      } satisfies ChatReply;
    case "cancelled":
      return {
        type: "failed",
        message: `The request to ${NAME} was cancelled`
      } satisfies ChatReply;
    case "unreachable":
      return {
        type: "failed",
        message: `Could not reach ${NAME}`
      } satisfies ChatReply;
  }
}

/** Plain chat over the Anthropic Messages API; the key goes only in the request header. */
export class AnthropicTransport implements ChatTransport {
  constructor(private readonly config: ApiConfig) {}

  async ask({ prompt, signal }: { prompt: string; signal: AbortSignal }) {
    const { key } = this.config;
    if (key === undefined) {
      return {
        type: "failed",
        message: "The Anthropic API needs an API key"
      } satisfies ChatReply;
    }

    const body = anthropicRequestBody({
      model: this.config.model,
      effort: this.config.effort,
      prompt
    });
    const problem = anthropicRequestProblem(body);
    if (problem !== undefined) {
      return {
        type: "failed",
        message: `The request to the Anthropic API is invalid: ${problem}`
      } satisfies ChatReply;
    }

    const outcome = await send({
      url: resolveUrl({
        base: this.config.baseUrl,
        path: ANTHROPIC_MESSAGES_PATH
      }),
      method: "POST",
      headers: {
        "x-api-key": key,
        "anthropic-version": ANTHROPIC_VERSION,
        "content-type": "application/json"
      },
      body: JSON.stringify(body),
      timeoutMs: HTTP_TIMEOUTS_MS.chatReply,
      signal
    });
    return outcomeReply({
      outcome,
      config: this.config
    });
  }
}
