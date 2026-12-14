import type { ApiConfig } from "@/shared/src/agent/api/api-types.ts";
import { ApiProtocol } from "@/shared/src/agent/api/api-types.ts";

import { createAnthropicTransport } from "./anthropic-transport.ts";
import { createOpenAiTransport } from "./openai-compatible-transport.ts";

/** The `ChatTransport` that speaks `config`'s provider's wire format. */
export function createApiTransport(config: ApiConfig) {
  switch (config.provider.protocol) {
    case ApiProtocol.ANTHROPIC_MESSAGES:
      return createAnthropicTransport(config);
    case ApiProtocol.OPENAI_CHAT_COMPLETIONS:
      return createOpenAiTransport({ config });
  }
}
