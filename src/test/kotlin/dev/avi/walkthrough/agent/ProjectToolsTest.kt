package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ProjectPath
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import kotlin.io.path.createDirectories
import kotlin.io.path.writeBytes
import kotlin.io.path.writeText

internal class ProjectToolsTest {
  @TempDir
  lateinit var root: Path

  private fun tools(limits: ToolLimits = ToolLimits()): ProjectTools {
    root.resolve("src").createDirectories()
    root.resolve("src/Main.kt").writeText((1..10).joinToString("\n") { "line $it" } + "\n")
    root.resolve("src/Api.kt").writeText("fun call() = fetch()\n")
    root.resolve("node_modules/lib").createDirectories()
    root.resolve("node_modules/lib/index.js").writeText("fetch()\n")
    root.resolve(".git").createDirectories()
    root.resolve("logo.png").writeBytes(byteArrayOf(1, 0, 2))
    root.resolve("data.txt").writeBytes(byteArrayOf(65, 0, 66))
    return ProjectTools(root, limits)
  }

  @Test
  fun `lists a folder without dependencies, vcs folders or binaries`() {
    val result = tools().run(ToolCall.ListDirectory(null))
    assertEquals("data.txt\nsrc/", result.text)
    assertEquals("Listing the project", result.progress)
  }

  @Test
  fun `reads a range with line numbers and says how to read on`() {
    val tools = tools(ToolLimits(maxReadLines = 3))
    val result = tools.run(ToolCall.ReadFile(ProjectPath("src/Main.kt"), LineRange(4, 9)))
    assertEquals("Reading src/Main.kt", result.progress)
    assertEquals(
      "src/Main.kt lines 4-6 of 10\n4| line 4\n5| line 5\n6| line 6\n… (10 lines in all; read from line 7 for more)",
      result.text
    )
  }

  @Test
  fun `a range past the end is clamped to the file`() {
    val result = tools().run(ToolCall.ReadFile(ProjectPath("src/Main.kt"), LineRange(9, Int.MAX_VALUE)))
    assertEquals("src/Main.kt lines 9-10 of 10\n9| line 9\n10| line 10", result.text)
  }

  @Test
  fun `refuses paths outside the project, in skipped folders and binary files`() {
    val tools = tools()
    val outside = Files.createTempFile("outside", ".txt")
    try {
      val escaping = root.relativize(outside).toString().replace('\\', '/')
      assertTrue("outside the project" in tools.run(ToolCall.ReadFile(ProjectPath(escaping), null)).text)
    } finally {
      Files.deleteIfExists(outside)
    }
    assertTrue("skip" in tools.run(ToolCall.ReadFile(ProjectPath("node_modules/lib/index.js"), null)).text)
    assertTrue("binary" in tools.run(ToolCall.ReadFile(ProjectPath("data.txt"), null)).text)
    assertTrue("does not exist" in tools.run(ToolCall.ReadFile(ProjectPath("src/Nope.kt"), null)).text)
  }

  @Test
  fun `searches contents, skipping dependencies, narrowed by a glob`() {
    val tools = tools()
    val result = tools.run(ToolCall.Search("""fetch\(""", null))
    assertEquals("src/Api.kt:1: fun call() = fetch()", result.text)
    assertEquals("""Searching for fetch\(""", result.progress)
    assertEquals("No matches for line", tools.run(ToolCall.Search("line", "*.js")).text)
    assertTrue("src/Main.kt:1: line 1" in tools.run(ToolCall.Search("line", "src/*.kt")).text)
  }

  @Test
  fun `an invalid regular expression is searched as plain text`() {
    val result = tools().run(ToolCall.Search("fetch(", null))
    assertFalse(result.text.startsWith("No matches"), result.text)
  }

  @Test
  fun `results are capped`() {
    val result = tools(ToolLimits(maxResultLength = 20)).run(ToolCall.ReadFile(ProjectPath("src/Main.kt"), null))
    assertTrue(result.text.endsWith("(cut to 20 characters)"), result.text)
  }
}
