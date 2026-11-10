package dev.avi.walkthrough.agent

import dev.avi.walkthrough.AgentChoice
import dev.avi.walkthrough.model.ModelId
import dev.avi.walkthrough.ui.EffortView
import dev.avi.walkthrough.ui.ModelOption
import dev.avi.walkthrough.ui.ModelView
import dev.avi.walkthrough.ui.PageMessage
import dev.avi.walkthrough.ui.PageMessages
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class ModelCatalogTest {
  @Test
  fun `Microsoft Copilot suggests no model, the CLIs do`() {
    assertTrue(ModelCatalog.suggestions(AgentKind.CLAUDE).isNotEmpty())
    assertTrue(ModelCatalog.suggestions(AgentKind.MICROSOFT_COPILOT).isEmpty())
  }

  @Test
  fun `the picker lists what is installed, Microsoft Copilot only on Windows 10 or newer`() {
    val installed = listOf(AgentKind.CLAUDE, AgentKind.GEMINI)
    assertEquals(
      installed + AgentKind.MICROSOFT_COPILOT,
      OfferedAgents.of(installed, isWindows10OrNewer = true) { false }
    )
    assertEquals(installed, OfferedAgents.of(installed, isWindows10OrNewer = false) { false })
    val view = ModelView.of(OfferedAgents.of(installed, true) { false }, AgentChoice.Auto, AgentKind.CLAUDE) { null }
    val agents =
      view
        ?.options
        ?.map { it.agent }
        .orEmpty()
        .distinct()
    assertEquals(listOf("auto", "claude", "gemini", "microsoft-copilot"), agents)
    assertTrue(view?.options.orEmpty().any { it.agent == "claude" && it.model == "opus" })
    assertEquals(1, view?.options.orEmpty().count { it.agent == "microsoft-copilot" })
  }

  @Test
  fun `a fixed agent shows its chosen model as the current entry`() {
    val view =
      ModelView.of(listOf(AgentKind.CLAUDE), AgentChoice.Fixed(AgentKind.CLAUDE), AgentKind.CLAUDE) {
        ModelId("opus")
      }
    assertEquals(ModelOption("claude", "Claude Code", "opus"), view?.current)
    assertNull(ModelView.of(emptyList(), AgentChoice.Auto, resolved = null) { null })
  }

  @Test
  fun `a blank model is no model`() {
    assertNull(ModelId.ofOrNull("  "))
    assertEquals(ModelId("x"), ModelId.ofOrNull(" x "))
    assertThrows(IllegalArgumentException::class.java) { ModelId("") }
  }

  @Test
  fun `the page's set-model message names an agent and clears the model when blank`() {
    assertEquals(
      PageMessage.SetModel(AgentChoice.Fixed(AgentKind.CLAUDE), ModelId("opus")),
      PageMessages.parse("""{"type":"setModel","agent":"claude","model":"opus"}""")
    )
    assertEquals(
      PageMessage.SetModel(AgentChoice.Auto, null),
      PageMessages.parse("""{"type":"setModel","agent":"auto","model":""}""")
    )
    assertNull(PageMessages.parse("""{"type":"setModel","agent":"nope","model":""}"""))
  }

  @Test
  fun `effort levels differ by agent and are absent where the agent has none`() {
    assertEquals(Effort.entries, Effort.supported(AgentKind.CLAUDE))
    assertTrue(Effort.supported(AgentKind.GEMINI).isEmpty())
    assertNull(EffortView.of(AgentKind.MICROSOFT_COPILOT, chosen = null))
    assertEquals("high", EffortView.of(AgentKind.CODEX, Effort.HIGH)?.current)
    val high = PageMessages.parse("""{"type":"setEffort","effort":"high"}""")
    assertEquals(PageMessage.SetEffort(Effort.HIGH), high)
    assertEquals(PageMessage.SetEffort(null), PageMessages.parse("""{"type":"setEffort","effort":""}"""))
  }
}
