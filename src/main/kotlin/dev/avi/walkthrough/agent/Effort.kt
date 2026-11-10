package dev.avi.walkthrough.agent

/** How hard the model thinks before answering; separate from which model runs. */
internal enum class Effort(
  val id: String,
  val label: String
) {
  LOW("low", "Low"),
  MEDIUM("medium", "Medium"),
  HIGH("high", "High"),
  XHIGH("xhigh", "Extra high"),
  MAX("max", "Max");

  companion object {
    fun byId(id: String?) = entries.firstOrNull { it.id == id }

    /** The levels [kind]'s CLI takes; empty when it has no such setting (Gemini CLI, Microsoft Copilot). */
    fun supported(kind: AgentKind): List<Effort> =
      when (kind) {
        AgentKind.CLAUDE -> entries

        AgentKind.CODEX, AgentKind.COPILOT -> listOf(LOW, MEDIUM, HIGH, XHIGH)

        AgentKind.OPENCODE -> listOf(HIGH, MAX)

        AgentKind.ANTHROPIC_API -> listOf(LOW, MEDIUM, HIGH, MAX)

        AgentKind.OPENAI_API -> listOf(LOW, MEDIUM, HIGH)

        AgentKind.GEMINI,
        AgentKind.MICROSOFT_COPILOT,
        AgentKind.GEMINI_API,
        AgentKind.META_API,
        AgentKind.XAI_API,
        AgentKind.MISTRAL_API,
        AgentKind.DEEPSEEK_API,
        AgentKind.GROQ_API,
        AgentKind.OPENROUTER_API,
        AgentKind.OLLAMA,
        AgentKind.LM_STUDIO,
        AgentKind.OPENAI_COMPATIBLE -> emptyList()
      }
  }
}
