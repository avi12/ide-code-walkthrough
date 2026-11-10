package dev.avi.walkthrough.agent.api

import dev.avi.walkthrough.agent.ChatReply
import dev.avi.walkthrough.agent.ChatTransport

/** The [ChatTransport] that speaks [ApiConfig]'s provider's wire format. */
internal object ApiTransports {
  fun create(config: ApiConfig): ChatTransport =
    when (config.provider.protocol) {
      ApiProtocol.ANTHROPIC_MESSAGES -> AnthropicTransport(config)
      ApiProtocol.OPENAI_CHAT_COMPLETIONS -> OpenAiCompatibleTransport(config)
    }
}
