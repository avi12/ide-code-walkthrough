package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.ModelId
import dev.avi.walkthrough.ui.ModelView
import dev.avi.walkthrough.ui.PageMessage
import dev.avi.walkthrough.ui.PageMessages
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class ModelCatalogTest {
  @Test
  fun `only the CLI agents take a model`() {
    assertTrue(ModelCatalog.isChoosable(AgentKind.CLAUDE))
    assertFalse(ModelCatalog.isChoosable(AgentKind.MICROSOFT_COPILOT))
    assertNull(ModelView.of(AgentKind.MICROSOFT_COPILOT, chosen = null))
    assertNull(ModelView.of(kind = null, chosen = null))
  }

  @Test
  fun `the picker shows the chosen model and the agent's suggestions`() {
    val view = ModelView.of(AgentKind.CLAUDE, ModelId("opus"))
    assertEquals("opus", view?.current)
    assertTrue("sonnet" in view?.suggestions.orEmpty())
    assertEquals("", ModelView.of(AgentKind.CLAUDE, chosen = null)?.current)
  }

  @Test
  fun `a blank model is no model`() {
    assertNull(ModelId.ofOrNull("  "))
    assertEquals(ModelId("x"), ModelId.ofOrNull(" x "))
    assertThrows(IllegalArgumentException::class.java) { ModelId("") }
  }

  @Test
  fun `the page's set-model message clears the choice when blank`() {
    assertEquals(PageMessage.SetModel(ModelId("opus")), PageMessages.parse("""{"type":"setModel","model":"opus"}"""))
    assertEquals(PageMessage.SetModel(null), PageMessages.parse("""{"type":"setModel","model":" "}"""))
  }
}
