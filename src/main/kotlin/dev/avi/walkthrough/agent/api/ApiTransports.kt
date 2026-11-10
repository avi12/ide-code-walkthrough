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

internal class AnthropicTransport(
  private val config: ApiConfig
) : ChatTransport {
  override fun ask(prompt: String): ChatReply =
    ChatReply.Failed("${config.provider.displayName} is not implemented yet")
}

internal class OpenAiCompatibleTransport(
  private val config: ApiConfig
) : ChatTransport {
  override fun ask(prompt: String): ChatReply =
    ChatReply.Failed("${config.provider.displayName} is not implemented yet")
}
