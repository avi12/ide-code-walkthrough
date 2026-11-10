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
  /** What to ask for when the user picked no model; null where the server's own list decides. */
  val defaultModel: ModelId?,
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
    defaultModel = ModelId("claude-sonnet-5-5"),
    isLocal = false
  ),
  OPENAI(
    id = "openai-api",
    displayName = "OpenAI API",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access = ApiAccess.KEY_REQUIRED,
    keyVariable = "OPENAI_API_KEY",
    defaultBaseUrl = BaseUrl.of("https://api.openai.com/v1"),
    defaultModel = ModelId("gpt-5-mini"),
    isLocal = false
  ),
  GEMINI(
    id = "gemini-api",
    displayName = "Gemini API",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access = ApiAccess.KEY_REQUIRED,
    keyVariable = "GEMINI_API_KEY",
    defaultBaseUrl = BaseUrl.of("https://generativelanguage.googleapis.com/v1beta/openai"),
    defaultModel = ModelId("gemini-2.5-flash"),
    isLocal = false
  ),
  META(
    id = "meta-api",
    displayName = "Meta Llama API",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access = ApiAccess.KEY_REQUIRED,
    keyVariable = "LLAMA_API_KEY",
    defaultBaseUrl = BaseUrl.of("https://api.llama.com/compat/v1"),
    defaultModel = ModelId("Llama-3.3-70B-Instruct"),
    isLocal = false
  ),
  XAI(
    id = "xai-api",
    displayName = "xAI API",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access = ApiAccess.KEY_REQUIRED,
    keyVariable = "XAI_API_KEY",
    defaultBaseUrl = BaseUrl.of("https://api.x.ai/v1"),
    defaultModel = ModelId("grok-4"),
    isLocal = false
  ),
  MISTRAL(
    id = "mistral-api",
    displayName = "Mistral API",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access = ApiAccess.KEY_REQUIRED,
    keyVariable = "MISTRAL_API_KEY",
    defaultBaseUrl = BaseUrl.of("https://api.mistral.ai/v1"),
    defaultModel = ModelId("mistral-large-latest"),
    isLocal = false
  ),
  DEEPSEEK(
    id = "deepseek-api",
    displayName = "DeepSeek API",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access = ApiAccess.KEY_REQUIRED,
    keyVariable = "DEEPSEEK_API_KEY",
    defaultBaseUrl = BaseUrl.of("https://api.deepseek.com/v1"),
    defaultModel = ModelId("deepseek-chat"),
    isLocal = false
  ),
  GROQ(
    id = "groq-api",
    displayName = "Groq API",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access = ApiAccess.KEY_REQUIRED,
    keyVariable = "GROQ_API_KEY",
    defaultBaseUrl = BaseUrl.of("https://api.groq.com/openai/v1"),
    defaultModel = ModelId("llama-3.3-70b-versatile"),
    isLocal = false
  ),
  OPENROUTER(
    id = "openrouter-api",
    displayName = "OpenRouter",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access = ApiAccess.KEY_REQUIRED,
    keyVariable = "OPENROUTER_API_KEY",
    defaultBaseUrl = BaseUrl.of("https://openrouter.ai/api/v1"),
    defaultModel = ModelId("openai/gpt-5-mini"),
    isLocal = false
  ),
  OLLAMA(
    id = "ollama",
    displayName = "Ollama (local)",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access = ApiAccess.KEY_OPTIONAL,
    keyVariable = null,
    defaultBaseUrl = BaseUrl.of("http://localhost:11434/v1"),
    defaultModel = null,
    isLocal = true
  ),
  LM_STUDIO(
    id = "lm-studio",
    displayName = "LM Studio (local)",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access = ApiAccess.KEY_OPTIONAL,
    keyVariable = null,
    defaultBaseUrl = BaseUrl.of("http://localhost:1234/v1"),
    defaultModel = null,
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
    defaultModel = null,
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
