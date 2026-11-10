package dev.avi.walkthrough

import dev.avi.walkthrough.agent.AgentBackend
import dev.avi.walkthrough.agent.AgentEvent
import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.agent.AgentRegistry
import dev.avi.walkthrough.agent.AgentRequest
import dev.avi.walkthrough.agent.AgentRun
import dev.avi.walkthrough.agent.OfferedAgents
import dev.avi.walkthrough.agent.WalkthroughParser
import dev.avi.walkthrough.model.Role
import dev.avi.walkthrough.model.SessionId
import dev.avi.walkthrough.model.StepCursor
import java.nio.file.Path

/** Which agent conversation a run continues: the plugin's own, or a PADE session's (never remembered as ours). */
internal sealed interface ConversationTarget {
  data object Own : ConversationTarget

  data class Pade(
    val conversationId: SessionId,
    val agent: AgentKind
  ) : ConversationTarget
}

/** Runs the agent one prompt at a time and folds its events into the store. Only the newest run may write. */
internal class AgentConversation(
  private val store: SessionStore,
  private val projectRoot: Path?,
  /** Called once an answer is in the store, with the agent session to continue it with. */
  private val onAnswered: (SessionSnapshot, SessionId?) -> Unit
) {
  private val lock = Any()
  private var ownSessionId: SessionId? = null
  private var run: AgentRun? = null
  private var generation = 0

  fun send(
    prompt: String,
    target: ConversationTarget
  ) {
    val root = projectRoot
    if (root == null) {
      store.addTurn(Role.AGENT, "This project has no folder on disk")
      return
    }
    val backend = resolveBackend(target)
    if (backend == null) {
      store.addTurn(Role.AGENT, NO_AGENT_MESSAGE)
      return
    }
    cancel()
    val resume =
      when (target) {
        ConversationTarget.Own -> synchronized(lock) { ownSessionId }
        is ConversationTarget.Pade -> target.conversationId
      }
    val runGeneration = synchronized(lock) { ++generation }
    store.update { it.copy(isBusy = true, progress = "Asking ${backend.kind.displayName}", streamingText = "") }
    val request =
      AgentRequest(
        projectRoot = root,
        prompt = prompt,
        resumeSessionId = resume,
        model = Settings.get().model(backend.kind),
        effort = Settings.get().effort(backend.kind)
      )
    val started = backend.start(request) { event -> onEvent(event, target, runGeneration) }
    synchronized(lock) { run = started }
  }

  /** Works out which agent the next prompt goes to, so the chat can offer its models. Blocking (looks for CLIs). */
  fun refreshAgent() {
    resolveBackend(ConversationTarget.Own)
  }

  /** Continues an earlier chat's agent session (null starts a new one) on the next prompt. */
  fun resume(sessionId: SessionId?) {
    cancel()
    synchronized(lock) {
      ownSessionId = sessionId
      generation++
    }
  }

  fun cancel() {
    synchronized(lock) { run }?.cancel()
  }

  /** Forgets the plugin's own conversation; the next prompt starts a new agent session. */
  fun forget() {
    cancel()
    synchronized(lock) {
      ownSessionId = null
      generation++
    }
  }

  /** A PADE conversation can only be resumed by its own agent; otherwise the user's choice, preferring PADE's agent. */
  private fun resolveBackend(target: ConversationTarget): AgentBackend? {
    val choice =
      when (target) {
        ConversationTarget.Own -> Settings.get().agent
        is ConversationTarget.Pade -> AgentChoice.Fixed(target.agent)
      }
    val backend = AgentRegistry.resolve(choice, preferred = store.current.padeLink?.agent)
    store.update { it.copy(agent = backend?.kind, offeredAgents = OfferedAgents.here()) }
    return backend
  }

  private fun onEvent(
    event: AgentEvent,
    target: ConversationTarget,
    runGeneration: Int
  ) {
    val isStale = synchronized(lock) { runGeneration != generation }
    if (isStale) {
      return
    }
    when (event) {
      is AgentEvent.SessionStarted -> {
        remember(event.sessionId, target)
      }

      is AgentEvent.Progress -> {
        store.update { it.copy(progress = event.text) }
      }

      is AgentEvent.TextDelta -> {
        store.update { it.copy(streamingText = it.streamingText + event.text) }
      }

      is AgentEvent.Failed -> {
        finish("The agent failed: ${event.message}")
      }

      is AgentEvent.Finished -> {
        event.sessionId?.let { remember(it, target) }
        finish(event.text)
      }
    }
  }

  private fun remember(
    id: SessionId,
    target: ConversationTarget
  ) {
    if (target == ConversationTarget.Own) {
      synchronized(lock) { ownSessionId = id }
    }
  }

  private fun finish(agentText: String) {
    synchronized(lock) { run = null }
    store.update { it.copy(isBusy = false, progress = null, streamingText = "") }
    val answer = WalkthroughParser.parse(agentText)
    val turn = store.addTurn(Role.AGENT, answer.prose, answer.walkthrough)
    val hasSteps = answer.walkthrough?.steps?.isNotEmpty() == true
    val cursor =
      if (hasSteps) {
        StepCursor(turn.id, 0)
      } else {
        null
      }
    store.update { it.copy(cursor = cursor ?: it.cursor) }
    onAnswered(store.current, synchronized(lock) { ownSessionId })
  }

  private companion object {
    const val NO_AGENT_MESSAGE =
      "No agent CLI found. Install Claude Code, Codex, opencode, Copilot CLI or Gemini CLI, or pick one in Settings"
  }
}
