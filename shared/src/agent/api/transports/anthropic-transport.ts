import type { ChatReply, ChatTransport } from "@/shared/src/agent-contract.ts";
import { ChatReplyType } from "@/shared/src/agent-contract.ts";
import type { ApiConfig } from "@/shared/src/agent/api/api-types.ts";
import { ApiProtocol, resolveUrl } from "@/shared/src/agent/api/api-types.ts";
import { authHeaders } from "@/shared/src/agent/api/transports/auth-headers.ts";
import { RETRY_POLICIES } from "@/shared/src/net/retry.ts";

import {
  ANTHROPIC_MESSAGES_PATH,
  anthropicReply,
  anthropicRequestBody,
  anthropicRequestProblem
} from "./anthropic-wire.ts";
import type { HttpOutcome } from "./http.ts";
import { HTTP_TIMEOUTS_MS, send } from "./http.ts";
import { HttpMethod, HttpOutcomeKind } from "./http.ts";
import { noReply } from "./transport-failure.ts";

const NAME = "the Anthropic API";

function outcomeReply({ outcome, config }: { outcome: HttpOutcome; config: ApiConfig }) {
  switch (outcome.kind) {
    case HttpOutcomeKind.RESPONSE:
      return anthropicReply({
        status: outcome.status,
        body: outcome.body,
        key: config.key
      });
    case HttpOutcomeKind.CANCELLED:
      return {
        type: ChatReplyType.FAILED,
        message: `The request to ${NAME} was cancelled`
      } satisfies ChatReply;
    case HttpOutcomeKind.TIMEOUT:
    case HttpOutcomeKind.UNREACHABLE:
    case HttpOutcomeKind.DROPPED:
      return noReply({
        kind: outcome.kind,
        service: NAME,
        isLocal: config.provider.isLocal
      });
  }
}

async function askAnthropic({ config, prompt, signal }: { config: ApiConfig; prompt: string; signal: AbortSignal }) {
  const { key } = config;
  if (key === undefined) {
    return {
      type: ChatReplyType.FAILED,
      message: "The Anthropic API needs an API key"
    } satisfies ChatReply;
  }

  const body = anthropicRequestBody({
    model: config.model,
    effort: config.effort,
    prompt
  });
  const problem = anthropicRequestProblem(body);
  if (problem !== undefined) {
    return {
      type: ChatReplyType.FAILED,
      message: `The request to the Anthropic API is invalid: ${problem}`
    } satisfies ChatReply;
  }

  const outcome = await send({
    url: resolveUrl({
      base: config.baseUrl,
      path: ANTHROPIC_MESSAGES_PATH
    }),
    method: HttpMethod.POST,
    headers: {
      ...authHeaders({
        protocol: ApiProtocol.ANTHROPIC_MESSAGES,
        key
      }),
      "content-type": "application/json"
    },
    body: JSON.stringify(body),
    timeoutMs: HTTP_TIMEOUTS_MS.chatReply,
    signal,
    retry: RETRY_POLICIES.request
  });
  return outcomeReply({
    outcome,
    config
  });
}

/** Plain chat over the Anthropic Messages API; the key goes only in the request header. */
export function createAnthropicTransport(config: ApiConfig) {
  return {
    ask: ({ prompt, signal }) =>
      askAnthropic({
        config,
        prompt,
        signal
      })
  } satisfies ChatTransport;
}
