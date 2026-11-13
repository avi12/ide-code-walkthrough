import type { ChatTransport } from "@/shared/src/agent-contract.ts";

import { AnthropicTransport } from "./anthropic-transport.ts";
import type { ApiConfig } from "./api-types.ts";
import { OpenAiCompatibleTransport } from "./openai-compatible-transport.ts";

/** The `ChatTransport` that speaks `config`'s provider's wire format. */
export function createApiTransport(config: ApiConfig): ChatTransport {
  switch (config.provider.protocol) {
    case "anthropic-messages":
      return new AnthropicTransport(config);
    case "openai-chat-completions":
      return new OpenAiCompatibleTransport(config);
  }
}
