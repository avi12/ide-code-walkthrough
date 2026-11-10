package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.ModelId

/** The models worth suggesting per agent; the picker also takes any name the agent's own CLI accepts. */
internal object ModelCatalog {
  private val SUGGESTIONS: Map<AgentKind, List<String>> =
    mapOf(
      AgentKind.CLAUDE to listOf("opus", "sonnet", "haiku", "claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"),
      AgentKind.CODEX to listOf("gpt-5", "gpt-5-codex"),
      AgentKind.COPILOT to listOf("claude-sonnet-4.5", "gpt-5"),
      AgentKind.GEMINI to listOf("gemini-2.5-pro", "gemini-2.5-flash")
    )

  /** Microsoft Copilot picks its own model; the other agents take one on their command line. */
  fun isChoosable(kind: AgentKind) = kind.launch is AgentLaunch.Cli

  fun suggestions(kind: AgentKind) = SUGGESTIONS[kind].orEmpty().map(::ModelId)
}
