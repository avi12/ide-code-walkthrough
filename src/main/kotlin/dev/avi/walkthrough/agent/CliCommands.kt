package dev.avi.walkthrough.agent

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
    kind: AgentKind,
    resume: SessionId?
  ): CliInvocation {
    val id = resume?.value
    val arguments =
      when (kind) {
        AgentKind.CLAUDE -> {
          CLAUDE + id?.let { listOf("--resume", it) }.orEmpty()
        }

        AgentKind.CODEX -> {
          if (id ==
            null
          ) {
            listOf("exec") + CODEX_OPTIONS + "-"
          } else {
            listOf("exec", "resume") + CODEX_OPTIONS + id + "-"
          }
        }

        AgentKind.OPENCODE -> {
          listOf("run", "--format", "json") + id?.let { listOf("--session", it) }.orEmpty()
        }

        AgentKind.COPILOT -> {
          COPILOT + id?.let { listOf("--resume=$it") }.orEmpty()
        }

        AgentKind.GEMINI -> {
          GEMINI + id?.let { listOf("--resume", it) }.orEmpty()
        }
      }
    val environment =
      when (kind) {
        AgentKind.OPENCODE -> COMMON_ENVIRONMENT + ("OPENCODE_CONFIG_CONTENT" to OPENCODE_PERMISSIONS)
        else -> COMMON_ENVIRONMENT
      }
    return CliInvocation(arguments, environment, isWindowsAppsHidden = kind == AgentKind.CODEX)
  }

  fun parser(
    kind: AgentKind,
    projectRoot: String
  ): StreamParser {
    val activity = ToolActivity(projectRoot)
    return when (kind) {
      AgentKind.CLAUDE -> ClaudeStreamParser(activity)
      AgentKind.CODEX -> CodexStreamParser(activity)
      AgentKind.OPENCODE -> OpencodeStreamParser(activity)
      AgentKind.COPILOT -> CopilotStreamParser(activity)
      AgentKind.GEMINI -> GeminiStreamParser(activity)
    }
  }

  /** PATH without the WindowsApps folders that hold Store app aliases. */
  fun pathWithoutWindowsApps(
    path: String,
    separator: String
  ): String = path.split(separator).filterNot { it.contains("WindowsApps", ignoreCase = true) }.joinToString(separator)
}
