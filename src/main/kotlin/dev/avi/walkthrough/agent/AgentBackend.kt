package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.SessionId
import java.nio.file.Path

/** The coding-agent CLIs the plugin can drive headlessly, in auto-detect preference order. */
internal enum class AgentKind(
  val id: String,
  val displayName: String,
  val executable: String
) {
  CLAUDE("claude", "Claude Code", "claude"),
  CODEX("codex", "Codex", "codex"),
  OPENCODE("opencode", "opencode", "opencode"),
  COPILOT("copilot", "GitHub Copilot CLI", "copilot"),
  GEMINI("gemini", "Gemini CLI", "gemini");

  companion object {
    const val AUTO_ID = "auto"

    fun byId(id: String) = entries.firstOrNull { it.id == id }
  }
}

/** One headless agent invocation. [resumeSessionId] continues an earlier conversation of the same agent. */
internal data class AgentRequest(
  val projectRoot: Path,
  val prompt: String,
  val resumeSessionId: SessionId?
)

internal sealed interface AgentEvent {
  /** The agent's session id, as soon as it is known; pass it back as [AgentRequest.resumeSessionId]. */
  data class SessionStarted(
    val sessionId: SessionId
  ) : AgentEvent

  /** A short status line such as "Reading src/App.kt", for the chat's progress row. */
  data class Progress(
    val text: String
  ) : AgentEvent

  /** Assistant text as it streams. */
  data class TextDelta(
    val text: String
  ) : AgentEvent

  data class Finished(
    val text: String,
    val sessionId: SessionId?
  ) : AgentEvent

  data class Failed(
    val message: String
  ) : AgentEvent
}

internal fun interface AgentListener {
  fun onEvent(event: AgentEvent)
}

internal interface AgentRun {
  fun cancel()
}

/** Runs one agent CLI headlessly. Events arrive on a background thread; exactly one Finished or Failed ends a run. */
internal interface AgentBackend {
  val kind: AgentKind

  fun start(
    request: AgentRequest,
    listener: AgentListener
  ): AgentRun
}
