package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.ProjectPath
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class ToolLoopTest {
  private val read = "```tools\n[{\"tool\":\"read\",\"path\":\"a.kt\"}]\n```"

  private fun explore(
    loop: ToolLoop,
    result: String
  ) {
    val step = loop.read(read)
    check(step is LoopStep.Explore) { "Expected tool calls, got $step" }
    loop.record(step, step.calls.map { ToolResult(it, "Reading a.kt", result) })
  }

  @Test
  fun `each prompt holds the tools, the task and everything explored so far`() {
    val loop = ToolLoop(task = "## The question\nHow?", maxRounds = 4)
    val first = loop.prompt()
    assertTrue(first.startsWith("## Your tools"))
    assertTrue(first.endsWith("## The question\nHow?"))
    explore(loop, "a.kt lines 1-1 of 1\n1| val x = 1")
    val second = loop.prompt()
    assertEquals(2, loop.round)
    val firstRound = "## Round 1: read a.kt\n### read a.kt\n```text\na.kt lines 1-1 of 1\n1| val x = 1\n```"
    assertTrue(firstRound in second, second)
  }

  @Test
  fun `the last round takes the tools away and a tool call then ends the loop`() {
    val loop = ToolLoop(task = "task", maxRounds = 2)
    assertFalse("last reply" in loop.prompt())
    explore(loop, "x")
    assertTrue("This is your last reply" in loop.prompt())
    assertEquals(LoopStep.OutOfRounds, loop.read(read))
    assertEquals(LoopStep.Answer("Here it is."), loop.read("Here it is."))
  }

  @Test
  fun `the oldest results are left out first when the prompt grows too long`() {
    val loop = ToolLoop(task = "task", maxRounds = 6, maxPromptLength = 3_500)
    explore(loop, "first ".repeat(200))
    explore(loop, "second ".repeat(200))
    val prompt = loop.prompt()
    assertTrue("## Round 1: read a.kt\n(Results left out to save space.)" in prompt, prompt)
    assertTrue("second second" in prompt)
    assertFalse("first first" in prompt)
  }

  @Test
  fun `rejected calls are reported back to the model`() {
    val loop = ToolLoop(task = "task")
    val step = loop.read("```tools\n[{\"tool\":\"read\",\"path\":\"../x\"}]\n```")
    check(step is LoopStep.Explore)
    loop.record(step, emptyList())
    assertTrue("- Not a valid call: {\"tool\":\"read\",\"path\":\"../x\"}" in loop.prompt())
  }

  @Test
  fun `an empty tools block reads as the prose answer`() {
    assertEquals(LoopStep.Answer("Fine."), ToolLoop(task = "t").read("Fine.\n```tools\n[]\n```"))
  }

  @Test
  fun `labels show the call`() {
    val loop = ToolLoop(task = "t")
    val step = LoopStep.Explore(listOf(ToolCall.ListDirectory(ProjectPath("src"))), emptyList(), "")
    loop.record(step, listOf(ToolResult(step.calls[0], "Listing src", "Main.kt")))
    assertTrue("## Round 1: list src" in loop.prompt())
  }
}
