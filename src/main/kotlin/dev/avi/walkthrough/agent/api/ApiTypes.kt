package dev.avi.walkthrough.agent.api

import dev.avi.walkthrough.model.ModelId
import java.net.URI

/** A secret for an API. Never printed: [toString] hides it, so a log line cannot leak it. */
@JvmInline
internal value class ApiKey(
  val value: String
) {
  init {
    require(value.isNotBlank()) { "An API key cannot be blank" }
  }

  override fun toString() = "ApiKey(***)"
}

/** The root a provider's paths hang off, such as `http://localhost:11434/v1`; always http(s), never a trailing slash. */
@JvmInline
internal value class BaseUrl private constructor(
  val value: String
) {
  fun resolve(path: String): URI = URI.create("$value/${path.trimStart('/')}")

  companion object {
    fun ofOrNull(text: String?): BaseUrl? {
      val trimmed = text?.trim()?.trimEnd('/') ?: return null
      val uri = runCatching { URI.create(trimmed) }.getOrNull() ?: return null
      val isWebAddress = uri.scheme in setOf("http", "https") && !uri.host.isNullOrBlank()
      return trimmed.takeIf { isWebAddress }?.let(::BaseUrl)
    }

    fun of(text: String) = requireNotNull(ofOrNull(text)) { "Not an http(s) address: $text" }
  }
}

/** Which wire format a provider speaks. */
internal enum class ApiProtocol { ANTHROPIC_MESSAGES, OPENAI_CHAT_COMPLETIONS }

/** Where an API agent's key comes from, and whether it needs one. */
internal enum class ApiAccess {
  /** A key is required (the provider bills for it). */
  KEY_REQUIRED,

  /** A key may be set but a local server does not need one. */
  KEY_OPTIONAL
}

/** The services reachable with an API key or a local server's address; one [AgentKind] each. */
@Suppress("LongParameterList")
internal enum class ApiProvider(
  val id: String,
  val displayName: String,
  val protocol: ApiProtocol,
  val access: ApiAccess,
  val keyVariable: String?,
  val defaultBaseUrl: BaseUrl?,
  /** True when the model runs on this machine: nothing leaves it, and it costs nothing per call. */
  val isLocal: Boolean
) {
  ANTHROPIC(
    id = "anthropic-api",
    displayName = "Anthropic API",
    protocol = ApiProtocol.ANTHROPIC_MESSAGES,
    access = ApiAccess.KEY_REQUIRED,
    keyVariable = "ANTHROPIC_API_KEY",
    defaultBaseUrl = BaseUrl.of("https://api.anthropic.com"),
    isLocal = false
  ),
  OPENAI(
    id = "openai-api",
    displayName = "OpenAI API",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access = ApiAccess.KEY_REQUIRED,
    keyVariable = "OPENAI_API_KEY",
    defaultBaseUrl = BaseUrl.of("https://api.openai.com/v1"),
    isLocal = false
  ),
  OLLAMA(
    id = "ollama",
    displayName = "Ollama (local)",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access = ApiAccess.KEY_OPTIONAL,
    keyVariable = null,
    defaultBaseUrl = BaseUrl.of("http://localhost:11434/v1"),
    isLocal = true
  ),
  LM_STUDIO(
    id = "lm-studio",
    displayName = "LM Studio (local)",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access = ApiAccess.KEY_OPTIONAL,
    keyVariable = null,
    defaultBaseUrl = BaseUrl.of("http://localhost:1234/v1"),
    isLocal = true
  ),

  /** Any other OpenAI-compatible server (llama.cpp, vLLM, a gateway): the user gives its address. */
  OPENAI_COMPATIBLE(
    id = "openai-compatible",
    displayName = "OpenAI-compatible endpoint",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access = ApiAccess.KEY_OPTIONAL,
    keyVariable = "OPENAI_COMPATIBLE_API_KEY",
    defaultBaseUrl = null,
    isLocal = false
  )
}

/** Everything one API call needs, resolved: the address, the key if any, and what the user picked. */
internal data class ApiConfig(
  val provider: ApiProvider,
  val baseUrl: BaseUrl,
  val key: ApiKey?,
  val model: ModelId?,
  val effort: dev.avi.walkthrough.agent.Effort?
)
