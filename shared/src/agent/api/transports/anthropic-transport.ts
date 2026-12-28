import type { ChatTransport } from "@/shared/src/agent-contract.ts";
import type { ApiConfig } from "@/shared/src/agent/api/api-types.ts";
import { translate } from "@/shared/src/i18n/index.ts";

import {
  ANTHROPIC_MESSAGES_PATH,
  anthropicReply,
  anthropicRequestBody,
  anthropicRequestProblem
} from "./anthropic-wire.ts";
import { failedReply, postChat } from "./chat-request.ts";

const NAME = "the Anthropic API";

async function askAnthropic({ config, prompt, signal }: { config: ApiConfig; prompt: string; signal: AbortSignal }) {
  const { key } = config;
  if (key === undefined) {
    return failedReply("The Anthropic API needs an API key");
  }

  const body = anthropicRequestBody({
    model: config.model,
    effort: config.effort,
    prompt
  });
  const problem = anthropicRequestProblem(body);
  if (problem !== undefined) {
    return failedReply(`The request to the Anthropic API is invalid: ${problem}`);
  }

  return postChat({
    config,
    path: ANTHROPIC_MESSAGES_PATH,
    body,
    signal,
    service: NAME,
    unreachable: translate("error_unreachable", NAME),
    read: ({ status, body: reply }) =>
      anthropicReply({
        status,
        body: reply,
        key
      })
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
