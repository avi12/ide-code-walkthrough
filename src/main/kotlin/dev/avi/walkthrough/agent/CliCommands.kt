package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.ModelId
import dev.avi.walkthrough.model.SessionId

/** The arguments and environment for one headless, read-only CLI run; the prompt always goes to stdin. */
internal data class CliInvocation(
  val arguments: List<String>,
  val environment: Map<String, String>,
  /** Codex's Windows sandbox cannot start the Store `pwsh.exe` alias, so its folder is left off PATH. */
  val isWindowsAppsHidden: Boolean
)

internal object CliCommands {
  /** Only the read and search tools exist for Claude Code; anything else that would prompt is denied. */
  private val CLAUDE =
    listOf(
      "-p",
      "--output-format",
      "stream-json",
      "--verbose",
      "--include-partial-messages",
      "--tools",
      "Read,Grep,Glob",
      "--permission-mode",
      "dontAsk",
      "--strict-mcp-config"
    )

  private val CODEX_OPTIONS =
    listOf(
      "--json",
      "--skip-git-repo-check",
      "-c",
      "sandbox_mode=read-only",
      "-c",
      "approval_policy=never"
    )

  /** opencode merges this over the user's config: reading and searching allowed, everything else denied. */
  internal const val OPENCODE_PERMISSIONS =
    """{"permission":{"*":"deny","read":"allow","grep":"allow","glob":"allow","list":"allow",""" +
      """"edit":"deny","bash":"deny","webfetch":"deny","websearch":"deny","task":"deny"}}"""

  private val COPILOT =
    listOf(
      "--output-format",
      "json",
      "--available-tools=view,grep,glob",
      "--deny-tool=write",
      "--deny-tool=shell",
      "--allow-all-tools",
      "--no-ask-user",
      "--no-auto-update",
      "--disable-builtin-mcps"
    )

  /** Gemini CLI runs headless when stdin is piped, and leaves out tools that need approval (edits, shell). */
  private val GEMINI = listOf("--output-format", "stream-json", "--approval-mode", "default")

  private val COMMON_ENVIRONMENT = mapOf("NO_COLOR" to "1")

  fun invocation(
    tool: CliTool,
    resume: SessionId?,
    model: ModelId? = null,
    effort: Effort? = null
  ): CliInvocation {
    val id = resume?.value
    val modelArguments = model?.let { listOf(modelFlag(tool), it.value) }.orEmpty()
    val tuning = modelArguments + effortArguments(tool, effort)
    val arguments =
      when (tool) {
        CliTool.CLAUDE -> {
          CLAUDE + tuning + id?.let { listOf("--resume", it) }.orEmpty()
        }

        CliTool.CODEX -> {
          if (id ==
            null
          ) {
            listOf("exec") + CODEX_OPTIONS + tuning + "-"
          } else {
            listOf("exec", "resume") + CODEX_OPTIONS + tuning + id + "-"
          }
        }

        CliTool.OPENCODE -> {
          listOf("run", "--format", "json") + tuning + id?.let { listOf("--session", it) }.orEmpty()
        }

        CliTool.COPILOT -> {
          COPILOT + tuning + id?.let { listOf("--resume=$it") }.orEmpty()
        }

        CliTool.GEMINI -> {
          GEMINI + tuning + id?.let { listOf("--resume", it) }.orEmpty()
        }
      }
    val environment =
      when (tool) {
        CliTool.OPENCODE -> COMMON_ENVIRONMENT + ("OPENCODE_CONFIG_CONTENT" to OPENCODE_PERMISSIONS)
        else -> COMMON_ENVIRONMENT
      }
    return CliInvocation(arguments, environment, isWindowsAppsHidden = tool == CliTool.CODEX)
  }

  private fun effortArguments(
    tool: CliTool,
    effort: Effort?
  ): List<String> {
    val level = effort?.id ?: return emptyList()
    return when (tool) {
      CliTool.CLAUDE, CliTool.COPILOT -> listOf("--effort", level)
      CliTool.CODEX -> listOf("-c", "model_reasoning_effort=$level")
      CliTool.OPENCODE -> listOf("--variant", level)
      CliTool.GEMINI -> emptyList()
    }
  }

  private fun modelFlag(tool: CliTool) =
    when (tool) {
      CliTool.CODEX, CliTool.GEMINI -> "-m"
      else -> "--model"
    }

  fun parser(
    tool: CliTool,
    projectRoot: String
  ): StreamParser {
    val activity = ToolActivity(projectRoot)
    return when (tool) {
      CliTool.CLAUDE -> ClaudeStreamParser(activity)
      CliTool.CODEX -> CodexStreamParser(activity)
      CliTool.OPENCODE -> OpencodeStreamParser(activity)
      CliTool.COPILOT -> CopilotStreamParser(activity)
      CliTool.GEMINI -> GeminiStreamParser(activity)
    }
  }

  /** PATH without the WindowsApps folders that hold Store app aliases. */
  fun pathWithoutWindowsApps(
    path: String,
    separator: String
  ): String = path.split(separator).filterNot { it.contains("WindowsApps", ignoreCase = true) }.joinToString(separator)
}
