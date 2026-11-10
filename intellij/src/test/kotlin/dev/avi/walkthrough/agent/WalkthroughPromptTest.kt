package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ProjectPath
import dev.avi.walkthrough.model.WalkthroughStep
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class WalkthroughPromptTest {
  @Test
  fun `question asks for an entry-point trace, read-only, ending in the block`() {
    val prompt = WalkthroughPrompt.question("How does login work?")
    assertTrue(prompt.contains("read-only"))
    assertTrue(prompt.contains("entry point"))
    assertTrue(prompt.contains("```walkthrough"))
    assertTrue(prompt.contains("\"narration\""))
    assertTrue(prompt.endsWith("How does login work?"))
  }

  @Test
  fun `user text is kept verbatim, table pipes included`() {
    val text = "| a | b |\n|---|---|"
    assertTrue(WalkthroughPrompt.question(text).endsWith(text))
  }

  @Test
  fun `follow-up names the step it replies about`() {
    val step =
      WalkthroughStep(
        file = ProjectPath("src/Auth.kt"),
        lines = LineRange(4, 20),
        title = "Token check",
        explanation = "e",
        mermaid = null,
        narration = "n"
      )
    val prompt = WalkthroughPrompt.followUp("Why twice?", step)
    assertTrue(prompt.contains("\"Token check\""))
    assertTrue(prompt.contains("src/Auth.kt"))
    assertTrue(prompt.contains("lines 4-20"))
    assertTrue(prompt.contains("Only when your answer walks"))
    assertFalse(WalkthroughPrompt.followUp("Why?", null).contains("replying about"))
  }

  @Test
  fun `the example in the prompt parses with the parser`() {
    val prompt = WalkthroughPrompt.question("q")
    val example = prompt.substringAfter("## Answer format").substringBefore("Rules for the block")
    val parsed = WalkthroughParser.parse(example)
    assertEquals(1, parsed.walkthrough?.steps?.size)
  }
}
