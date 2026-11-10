package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.ModelId
import dev.avi.walkthrough.model.SessionId
import java.nio.file.Path

/** The agent CLIs the plugin drives headlessly, each by the program it runs. */
internal enum class CliTool(
  val executable: String
) {
  CLAUDE("claude"),
  CODEX("codex"),
  OPENCODE("opencode"),
  COPILOT("copilot"),
  GEMINI("gemini")
}

/** How an agent is reached: a CLI found on this machine, or a web service the plugin talks to itself. */
internal sealed interface AgentLaunch {
  data class Cli(
    val tool: CliTool
  ) : AgentLaunch

  /** Always reachable from here; it cannot read the project, so the plugin runs its read-only tools for it. */
  data object WebService : AgentLaunch
}

/** The agents the plugin can ask; the CLIs come first, in auto-detect preference order. */
internal enum class AgentKind(
  val id: String,
  val displayName: String,
  val launch: AgentLaunch
) {
  CLAUDE("claude", "Claude Code", AgentLaunch.Cli(CliTool.CLAUDE)),
  CODEX("codex", "Codex", AgentLaunch.Cli(CliTool.CODEX)),
  OPENCODE("opencode", "opencode", AgentLaunch.Cli(CliTool.OPENCODE)),
  COPILOT("copilot", "GitHub Copilot CLI", AgentLaunch.Cli(CliTool.COPILOT)),
  GEMINI("gemini", "Gemini CLI", AgentLaunch.Cli(CliTool.GEMINI)),

  /** The consumer chat at copilot.com, not GitHub Copilot: never picked by Auto, see [AgentRegistry.resolve]. */
  MICROSOFT_COPILOT("microsoft-copilot", "Microsoft Copilot", AgentLaunch.WebService);

  companion object {
    const val AUTO_ID = "auto"

    fun byId(id: String) = entries.firstOrNull { it.id == id }
  }
}

/** One headless agent invocation. [resumeSessionId] continues an earlier conversation of the same agent. */
internal data class AgentRequest(
  val projectRoot: Path,
  val prompt: String,
  val resumeSessionId: SessionId?,
  /** The model to ask for; null leaves it to the agent's own default. */
  val model: ModelId? = null,
  /** How hard to think; null leaves it to the agent's own default. */
  val effort: Effort? = null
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

/** Runs one agent headlessly. Events arrive on a background thread; exactly one Finished or Failed ends a run. */
internal interface AgentBackend {
  val kind: AgentKind

  fun start(
    request: AgentRequest,
    listener: AgentListener
  ): AgentRun
}
