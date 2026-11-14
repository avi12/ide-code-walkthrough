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

/** Whether a provider needs a key, and the environment variable that may hold it (null for a local server). */
internal data class ApiKeySource(
  val access: ApiAccess,
  val variable: String?
)

/** The services reachable with an API key or a local server's address; one [AgentKind] each. */
internal enum class ApiProvider(
  val id: String,
  val displayName: String,
  val protocol: ApiProtocol,
  val keySource: ApiKeySource,
  val defaultBaseUrl: BaseUrl?,
  /** What to ask for when the user picked no model; null where the server's own list decides. */
  val defaultModel: ModelId?
) {
  ANTHROPIC(
    id = "anthropic-api",
    displayName = "Anthropic API",
    protocol = ApiProtocol.ANTHROPIC_MESSAGES,
    keySource = ApiKeySource(ApiAccess.KEY_REQUIRED, "ANTHROPIC_API_KEY"),
    defaultBaseUrl = BaseUrl.of("https://api.anthropic.com"),
    defaultModel = ModelId("claude-sonnet-5-5")
  ),
  OPENAI(
    id = "openai-api",
    displayName = "OpenAI API",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    keySource = ApiKeySource(ApiAccess.KEY_REQUIRED, "OPENAI_API_KEY"),
    defaultBaseUrl = BaseUrl.of("https://api.openai.com/v1"),
    defaultModel = ModelId("gpt-5-mini")
  ),
  GEMINI(
    id = "gemini-api",
    displayName = "Gemini API",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    keySource = ApiKeySource(ApiAccess.KEY_REQUIRED, "GEMINI_API_KEY"),
    defaultBaseUrl = BaseUrl.of("https://generativelanguage.googleapis.com/v1beta/openai"),
    defaultModel = ModelId("gemini-2.5-flash")
  ),
  META(
    id = "meta-api",
    displayName = "Meta Llama API",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    keySource = ApiKeySource(ApiAccess.KEY_REQUIRED, "LLAMA_API_KEY"),
    defaultBaseUrl = BaseUrl.of("https://api.llama.com/compat/v1"),
    defaultModel = ModelId("Llama-3.3-70B-Instruct")
  ),
  XAI(
    id = "xai-api",
    displayName = "xAI API",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    keySource = ApiKeySource(ApiAccess.KEY_REQUIRED, "XAI_API_KEY"),
    defaultBaseUrl = BaseUrl.of("https://api.x.ai/v1"),
    defaultModel = ModelId("grok-4")
  ),
  MISTRAL(
    id = "mistral-api",
    displayName = "Mistral API",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    keySource = ApiKeySource(ApiAccess.KEY_REQUIRED, "MISTRAL_API_KEY"),
    defaultBaseUrl = BaseUrl.of("https://api.mistral.ai/v1"),
    defaultModel = ModelId("mistral-large-latest")
  ),
  DEEPSEEK(
    id = "deepseek-api",
    displayName = "DeepSeek API",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    keySource = ApiKeySource(ApiAccess.KEY_REQUIRED, "DEEPSEEK_API_KEY"),
    defaultBaseUrl = BaseUrl.of("https://api.deepseek.com/v1"),
    defaultModel = ModelId("deepseek-chat")
  ),
  GROQ(
    id = "groq-api",
    displayName = "Groq API",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    keySource = ApiKeySource(ApiAccess.KEY_REQUIRED, "GROQ_API_KEY"),
    defaultBaseUrl = BaseUrl.of("https://api.groq.com/openai/v1"),
    defaultModel = ModelId("llama-3.3-70b-versatile")
  ),
  OPENROUTER(
    id = "openrouter-api",
    displayName = "OpenRouter",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    keySource = ApiKeySource(ApiAccess.KEY_REQUIRED, "OPENROUTER_API_KEY"),
    defaultBaseUrl = BaseUrl.of("https://openrouter.ai/api/v1"),
    defaultModel = ModelId("openai/gpt-5-mini")
  ),
  OLLAMA(
    id = "ollama",
    displayName = "Ollama (local)",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    keySource = ApiKeySource(ApiAccess.KEY_OPTIONAL, null),
    defaultBaseUrl = BaseUrl.of("http://localhost:11434/v1"),
    defaultModel = null
  ),
  LM_STUDIO(
    id = "lm-studio",
    displayName = "LM Studio (local)",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    keySource = ApiKeySource(ApiAccess.KEY_OPTIONAL, null),
    defaultBaseUrl = BaseUrl.of("http://localhost:1234/v1"),
    defaultModel = null
  ),

  /** Any other OpenAI-compatible server (llama.cpp, vLLM, a gateway): the user gives its address. */
  OPENAI_COMPATIBLE(
    id = "openai-compatible",
    displayName = "OpenAI-compatible endpoint",
    protocol = ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    keySource = ApiKeySource(ApiAccess.KEY_OPTIONAL, "OPENAI_COMPATIBLE_API_KEY"),
    defaultBaseUrl = null,
    defaultModel = null
  );

  val access
    get() = keySource.access

  val keyVariable
    get() = keySource.variable

  /** True when the model runs on this machine: nothing leaves it, and it costs nothing per call. */
  val isLocal
    get() = keyVariable == null
}

/** Everything one API call needs, resolved: the address, the key if any, and what the user picked. */
internal data class ApiConfig(
  val provider: ApiProvider,
  val baseUrl: BaseUrl,
  val key: ApiKey?,
  val model: ModelId?,
  val effort: dev.avi.walkthrough.agent.Effort?
)
