package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ProjectPath
import dev.avi.walkthrough.schema.JsonSchemas
import dev.avi.walkthrough.schema.SchemaName
import dev.avi.walkthrough.schema.SchemaResult
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.Test

internal class WalkthroughParserTest {
  private val step =
    """{"file":"src/Main.kt","startLine":3,"endLine":9,"title":"Entry","explanation":"Starts **here**.",""" +
      """"narration":"The app starts here."}"""

  private fun answer(
    block: String,
    fence: String = "```walkthrough"
  ) = "The big picture.\n\n$fence\n$block\n```\n"

  @Test
  fun `parses a full walkthrough and keeps the prose without the block`() {
    val json =
      """{"title":"How it works","summary":"In short.","steps":[$step,""" +
        """{"file":"src/Api.kt","startLine":10,"endLine":12,"title":"Api","explanation":"Calls out.",""" +
        """"mermaid":"sequenceDiagram\n  A->>B: hi","narration":"Then it calls the server."}]}"""
    val parsed = WalkthroughParser.parse(answer(json))
    assertEquals("The big picture.", parsed.prose)
    val walkthrough = parsed.walkthrough ?: fail("No walkthrough")
    assertEquals("How it works", walkthrough.title)
    assertEquals("In short.", walkthrough.summary)
    assertEquals(2, walkthrough.steps.size)
    val first = walkthrough.steps[0]
    assertEquals(ProjectPath("src/Main.kt"), first.file)
    assertEquals(LineRange(3, 9), first.lines)
    assertEquals("Starts **here**.", first.explanation)
    assertNull(first.mermaid)
    assertEquals("The app starts here.", first.narration)
    assertEquals("sequenceDiagram\n  A->>B: hi", walkthrough.steps[1].mermaid)
  }

  @Test
  fun `text without a block is all prose`() {
    val parsed = WalkthroughParser.parse("  Just an answer.  ")
    assertEquals(ParsedAnswer("Just an answer.", null), parsed)
  }

  @Test
  fun `invalid json leaves the text untouched`() {
    val text = answer("{not json at all")
    val parsed = WalkthroughParser.parse(text)
    assertNull(parsed.walkthrough)
    assertEquals(text.trim(), parsed.prose)
  }

  @Test
  fun `untagged or json fence with steps is accepted`() {
    assertNotNull(WalkthroughParser.parse(answer("""{"steps":[$step]}""", fence = "```")).walkthrough)
    assertNotNull(WalkthroughParser.parse(answer("""{"steps":[$step]}""", fence = "```json")).walkthrough)
  }

  @Test
  fun `untagged fence without steps is ignored`() {
    val text = "Look:\n```\nval x = 1\n```"
    assertEquals(ParsedAnswer(text, null), WalkthroughParser.parse(text))
  }

  @Test
  fun `tagged block wins over an earlier code block, and prose keeps the code block`() {
    val text = "Example:\n```kotlin\nfun a() = 1\n```\n\n```walkthrough\n{\"steps\":[$step]}\n```"
    val parsed = WalkthroughParser.parse(text)
    assertNotNull(parsed.walkthrough)
    assertEquals("Example:\n```kotlin\nfun a() = 1\n```", parsed.prose)
  }

  @Test
  fun `trailing junk after the json and text after the fence are tolerated`() {
    val text = "Intro\n```walkthrough\nHere you go: {\"steps\":[$step]} // done\n```\nThat is all."
    val parsed = WalkthroughParser.parse(text)
    assertEquals(1, parsed.walkthrough?.steps?.size)
    assertEquals("Intro\nThat is all.", parsed.prose)
  }

  @Test
  fun `missing closing fence still parses`() {
    val parsed = WalkthroughParser.parse("Intro\n```walkthrough\n{\"steps\":[$step]}")
    assertEquals(1, parsed.walkthrough?.steps?.size)
    assertEquals("Intro", parsed.prose)
  }

  @Test
  fun `a raw fence line inside a string does not cut the json short`() {
    val explanation = "See:\n```\ncode\n```"
    val raw = step.replace("Starts **here**.", explanation)
    val parsed = WalkthroughParser.parse("Intro\n```walkthrough\n{\"steps\":[$raw]}\n```")
    assertEquals(
      explanation,
      parsed.walkthrough
        ?.steps
        ?.single()
        ?.explanation
    )
    assertEquals("Intro", parsed.prose)
  }

  @Test
  fun `crlf line endings and tilde fences work`() {
    val text = "Intro\r\n~~~walkthrough\r\n{\"steps\":[$step]}\r\n~~~\r\n"
    assertEquals(
      1,
      WalkthroughParser
        .parse(text)
        .walkthrough
        ?.steps
        ?.size
    )
  }

  @Test
  fun `invalid steps are dropped, valid ones kept`() {
    val bad =
      listOf(
        """{"file":"a.kt","startLine":0,"endLine":2,"title":"t","explanation":"e"}""",
        """{"file":"a.kt","startLine":5,"endLine":2,"title":"t","explanation":"e"}""",
        """{"file":"a.kt","startLine":1.5,"title":"t","explanation":"e"}""",
        """{"file":"","startLine":1,"title":"t","explanation":"e"}""",
        """{"file":"C:/abs/a.kt","startLine":1,"title":"t","explanation":"e"}""",
        """{"file":"/abs/a.kt","startLine":1,"title":"t","explanation":"e"}""",
        """{"file":"../up.kt","startLine":1,"title":"t","explanation":"e"}""",
        """{"file":"a.kt","startLine":1,"explanation":"e"}""",
        """{"file":"a.kt","startLine":1,"title":"t"}""",
        """{"startLine":1,"title":"t","explanation":"e"}""",
        """"not an object""""
      )
    val json = """{"title":"T","steps":[${bad.joinToString(",")},$step]}"""
    val steps = WalkthroughParser.parse(answer(json)).walkthrough?.steps
    assertEquals(listOf(ProjectPath("src/Main.kt")), steps?.map { it.file })
  }

  @Test
  fun `no valid step means no walkthrough`() {
    val json = """{"title":"T","steps":[{"file":"a.kt"}]}"""
    assertNull(WalkthroughParser.parse(answer(json)).walkthrough)
    assertNull(WalkthroughParser.parse(answer("""{"title":"T"}""")).walkthrough)
  }

  @Test
  fun `lenient values are normalized`() {
    val json =
      """{"steps":[{"file":".\\src\\win\\File.kt","startLine":4,"endLine":7.0,"title":" T ",""" +
        """"explanation":"E","mermaid":"```mermaid\nflowchart LR\n  A-->B\n```","narration":"  "}]}"""
    val parsed = (WalkthroughParser.parse(answer(json)).walkthrough ?: fail("No walkthrough")).steps.single()
    assertEquals(ProjectPath("src/win/File.kt"), parsed.file)
    assertEquals(LineRange(4, 7), parsed.lines)
    assertEquals("T", parsed.title)
    assertEquals("flowchart LR\n  A-->B", parsed.mermaid)
    assertEquals("T", parsed.narration)
  }

  @Test
  fun `a block that breaks the schema as a whole is prose`() {
    val notAnArray = """{"title":"T","steps":{"file":"a.kt"}}"""
    val badTitle = """{"title":7,"steps":[$step]}"""
    listOf(notAnArray, badTitle).forEach { block ->
      val parsed = WalkthroughParser.parse(answer(block))
      assertNull(parsed.walkthrough, block)
      assertTrue(block in parsed.prose, block)
    }
  }

  @Test
  fun `the example in the prompt matches the schema`() {
    val prompt = WalkthroughPrompt.question("How does it start?")
    val lines = FencedBlocks.lines(prompt)
    val example = FencedBlocks.find(lines).single { it.tag == WalkthroughPrompt.BLOCK_TAG }
    assertEquals(SchemaResult.Valid, JsonSchemas.validate(SchemaName.WALKTHROUGH, example.content))
    assertNotNull(WalkthroughParser.parse(prompt).walkthrough)
  }

  @Test
  fun `missing end line means a one-line range, missing title means the default`() {
    val json = """{"steps":[{"file":"a.kt","startLine":8,"title":"t","explanation":"e"}]}"""
    val walkthrough = WalkthroughParser.parse(answer(json)).walkthrough
    assertEquals(LineRange(8, 8), walkthrough?.steps?.single()?.lines)
    assertEquals("Walkthrough", walkthrough?.title)
    assertEquals("", walkthrough?.summary)
  }

  @Test
  fun `the last walkthrough block wins`() {
    val first = """{"title":"First","steps":[$step]}"""
    val second = """{"title":"Second","steps":[$step]}"""
    val text = "```walkthrough\n$first\n```\nMiddle\n```walkthrough\n$second\n```"
    val parsed = WalkthroughParser.parse(text)
    assertEquals("Second", parsed.walkthrough?.title)
    assertEquals("```walkthrough\n$first\n```\nMiddle", parsed.prose)
  }

  @Test
  fun `project paths are normalized or rejected`() {
    assertEquals(ProjectPath("a/b.kt"), WalkthroughJson.projectPath(" a\\b.kt "))
    assertEquals(ProjectPath("a/b.kt"), WalkthroughJson.projectPath("./a/b.kt"))
    assertNull(WalkthroughJson.projectPath("D:\\x\\b.kt"))
    assertNull(WalkthroughJson.projectPath("a/../../b.kt"))
  }

  @Test
  fun `focus ranges are kept when they sit inside the step and dropped when they do not`() {
    val json =
      """{"title":"T","steps":[{"file":"a.kt","startLine":10,"endLine":30,"title":"S","explanation":"E",""" +
        """"focus":[{"startLine":12,"endLine":15},{"startLine":2,"endLine":4},{"startLine":20,"endLine":40},""" +
        """{"startLine":25,"endLine":28}]}]}"""
    val step =
      WalkthroughParser
        .parse("```walkthrough\n$json\n```")
        .walkthrough
        ?.steps
        ?.single()
    assertEquals(listOf(LineRange(12, 15), LineRange(25, 28)), step?.focus)
  }
}
