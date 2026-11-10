package dev.avi.walkthrough.agent

import com.intellij.openapi.application.ApplicationManager
import dev.avi.walkthrough.Settings
import dev.avi.walkthrough.agent.api.ApiAccess
import dev.avi.walkthrough.agent.api.ApiConfig
import dev.avi.walkthrough.agent.api.ApiKeyStore
import dev.avi.walkthrough.agent.api.ApiProvider
import dev.avi.walkthrough.agent.api.ApiTransports
import dev.avi.walkthrough.model.SessionId
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

/**
 * An API (Anthropic, OpenAI, or a local OpenAI-compatible server) as an agent. The model cannot read the project, so
 * [TextToolAgent] runs the read-only tools for it, over the provider's [ApiTransports] transport.
 */
internal class ApiAgentBackend(
  override val kind: AgentKind,
  private val provider: ApiProvider
) : AgentBackend {
  override fun start(
    request: AgentRequest,
    listener: AgentListener
  ): AgentRun {
    val run = ApiAgentRun(kind = kind, provider = provider, request = request, listener = listener)
    ApplicationManager.getApplication().executeOnPooledThread { run.execute() }
    return run
  }
}

/** What outlives a run: the earlier turns of each conversation, replayed by follow-ups. */
internal object ApiConversations {
  val memory = ConversationMemory()
}

private sealed interface ConfigResult {
  data class Ready(
    val config: ApiConfig
  ) : ConfigResult

  data class Missing(
    val reason: String
  ) : ConfigResult
}

private class ApiAgentRun(
  private val kind: AgentKind,
  private val provider: ApiProvider,
  private val request: AgentRequest,
  private val listener: AgentListener
) : AgentRun {
  private val isCancelled = AtomicBoolean(false)

  override fun cancel() {
    isCancelled.set(true)
  }

  fun execute() {
    val config =
      when (val resolved = resolve()) {
        is ConfigResult.Ready -> {
          resolved.config
        }

        is ConfigResult.Missing -> {
          listener.onEvent(AgentEvent.Failed(resolved.reason))
          return
        }
      }
    val session = request.resumeSessionId ?: SessionId(UUID.randomUUID().toString())
    val agent =
      TextToolAgent(
        serviceName = provider.displayName,
        transport = ApiTransports.create(config),
        tools = ProjectTools(request.projectRoot)::run,
        isCancelled = isCancelled::get
      )
    val task = ApiConversations.memory.withHistory(id = request.resumeSessionId, prompt = request.prompt)
    agent.run(task = task, session = session) { events -> events.forEach(::deliver) }
  }

  private fun deliver(event: AgentEvent) {
    if (event is AgentEvent.Finished) {
      event.sessionId?.let { ApiConversations.memory.remember(id = it, request = request.prompt, answer = event.text) }
    }
    listener.onEvent(event)
  }

  private fun resolve(): ConfigResult {
    val settings = Settings.get()
    val baseUrl =
      settings.baseUrl(provider) ?: return ConfigResult.Missing("Set ${provider.displayName}'s address in Settings")
    val key = ApiKeyStore.lookup(provider)
    val isKeyMissing = key == null && provider.access == ApiAccess.KEY_REQUIRED
    if (isKeyMissing) {
      val hint = provider.keyVariable?.let { " (or set $it)" }.orEmpty()
      return ConfigResult.Missing("Add ${provider.displayName}'s key in Settings$hint")
    }
    val config =
      ApiConfig(
        provider = provider,
        baseUrl = baseUrl,
        key = key,
        model = request.model ?: settings.model(kind),
        effort = request.effort ?: settings.effort(kind)
      )
    return ConfigResult.Ready(config)
  }
}
