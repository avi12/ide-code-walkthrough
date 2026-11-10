package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ProjectPath
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class ToolProtocolTest {
  private fun calls(reply: String): ToolRequest.Calls {
    val request = ToolProtocol.read(reply)
    check(request is ToolRequest.Calls) { "Expected calls, got $request" }
    return request
  }

  @Test
  fun `reads list, read and grep calls from a tools block`() {
    val reply =
      """
      |Let me look around.
      |
      |```tools
      |[{"tool":"list","path":"."},{"tool":"read","path":"src/Main.kt","startLine":3,"endLine":9},
      | {"tool":"grep","pattern":"fun main","glob":"*.kt"},{"tool":"list","path":"src/"}]
      |```
      """.trimMargin()
    val request = calls(reply)
    assertEquals(
      listOf(
        ToolCall.ListDirectory(null),
        ToolCall.ReadFile(ProjectPath("src/Main.kt"), LineRange(3, 9)),
        ToolCall.Search("fun main", "*.kt"),
        ToolCall.ListDirectory(ProjectPath("src"))
      ),
      request.calls
    )
    assertEquals("Let me look around.", request.prose)
    assertTrue(request.rejected.isEmpty())
  }

  @Test
  fun `a whole-file read has no range, an open one runs to the end`() {
    val reply =
      "```tools\n" + """[{"tool":"read","path":"a.kt"},{"tool":"read","path":"b.kt","startLine":40}]""" +
        "\n```"
    val whole = ToolCall.ReadFile(ProjectPath("a.kt"), null)
    val open = ToolCall.ReadFile(ProjectPath("b.kt"), LineRange(40, Int.MAX_VALUE))
    assertEquals(listOf(whole, open), calls(reply).calls)
  }

  @Test
  fun `paths that leave the project and unknown tools are rejected`() {
    val reply =
      "```tools\n" +
        """[{"tool":"read","path":"../secret"},{"tool":"read","path":"C:/Windows/win.ini"},""" +
        """{"tool":"read","path":"/etc/passwd"},{"tool":"write","path":"a.kt"},{"tool":"read","path":"ok.kt"}]""" +
        "\n```"
    val request = calls(reply)
    assertEquals(listOf(ToolCall.ReadFile(ProjectPath("ok.kt"), null)), request.calls)
    assertEquals(4, request.rejected.size)
  }

  @Test
  fun `a single call object works without an array`() {
    val reply = "```tools\n" + """{"tool":"grep","pattern":"x"}""" + "\n```"
    assertEquals(listOf(ToolCall.Search("x", null)), calls(reply).calls)
  }

  @Test
  fun `a reply with a walkthrough block or no tools block is the answer`() {
    val walkthrough = "Done.\n\n```tools\n[]\n```\n\n```walkthrough\n{\"steps\":[]}\n```"
    assertEquals(ToolRequest.Answer(walkthrough), ToolProtocol.read(walkthrough))
    assertEquals(ToolRequest.Answer("Just prose."), ToolProtocol.read("Just prose."))
  }

  @Test
  fun `the preamble names the block tag and the round budget`() {
    val preamble = ToolProtocol.preamble(maxRounds = 4)
    assertTrue("```tools" in preamble)
    assertTrue("at most 4 replies" in preamble)
  }
}
