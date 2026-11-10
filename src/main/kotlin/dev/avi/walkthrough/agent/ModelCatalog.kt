package dev.avi.walkthrough.agent

import com.intellij.openapi.application.ApplicationManager
import dev.avi.walkthrough.Settings
import dev.avi.walkthrough.agent.api.ApiKeyStore
import dev.avi.walkthrough.agent.api.ApiProtocol
import dev.avi.walkthrough.agent.api.ApiProvider
import dev.avi.walkthrough.agent.api.DiscoveryResult
import dev.avi.walkthrough.agent.api.ModelDiscovery
import dev.avi.walkthrough.model.ModelId

/** The models worth suggesting per agent; the picker also takes any name the agent's own CLI accepts. */
internal object ModelCatalog {
  private val SUGGESTIONS: Map<AgentKind, List<String>> =
    mapOf(
      AgentKind.CLAUDE to listOf("opus", "sonnet", "haiku"),
      AgentKind.CODEX to listOf("gpt-5", "gpt-5-codex"),
      AgentKind.COPILOT to listOf("claude-sonnet-4.5", "gpt-5"),
      AgentKind.GEMINI to listOf("gemini-2.5-pro", "gemini-2.5-flash"),
      AgentKind.ANTHROPIC_API to listOf("claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"),
      AgentKind.OPENAI_API to listOf("gpt-5", "gpt-5-mini")
    )

  /** Never blocks: for a server that lists its models, the last lookup, refreshed in the background when stale. */
  fun suggestions(kind: AgentKind): List<ModelId> {
    val fixed = SUGGESTIONS[kind].orEmpty().map(::ModelId)
    val provider = (kind.launch as? AgentLaunch.Api)?.provider
    if (provider == null || !provider.isDiscoverable) {
      return fixed
    }
    return discovered(provider) ?: fixed
  }

  private val ApiProvider.isDiscoverable get() =
    protocol == ApiProtocol.OPENAI_CHAT_COMPLETIONS &&
      this != ApiProvider.OPENAI

  private fun discovered(provider: ApiProvider): List<ModelId>? {
    val baseUrl = Settings.get().baseUrl(provider) ?: return null
    val discovery = ModelDiscovery.shared
    if (discovery.beginRefreshIfStale(provider, baseUrl)) {
      ApplicationManager.getApplication().executeOnPooledThread {
        try {
          discovery.refresh(provider, baseUrl, ApiKeyStore.lookup(provider))
        } finally {
          discovery.finishRefresh(provider, baseUrl)
        }
      }
    }
    return (discovery.cached(provider, baseUrl) as? DiscoveryResult.Found)?.models
  }
}
