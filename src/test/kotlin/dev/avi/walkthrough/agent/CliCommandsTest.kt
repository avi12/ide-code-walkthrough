package dev.avi.walkthrough.agent

import com.google.gson.JsonParser
import dev.avi.walkthrough.model.SessionId
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class CliCommandsTest {
  private val id = SessionId("abc")

  @Test
  fun `claude runs print mode with read-only tools and resumes by id`() {
    val fresh = CliCommands.invocation(CliTool.CLAUDE, resume = null).arguments
    assertEquals(listOf("-p", "--output-format", "stream-json", "--verbose"), fresh.take(4))
    assertTrue(fresh.containsAll(listOf("--tools", "Read,Grep,Glob", "--permission-mode", "dontAsk")))
    assertFalse("--resume" in fresh)
    val resumed = CliCommands.invocation(CliTool.CLAUDE, id).arguments
    assertEquals(listOf("--resume", "abc"), resumed.takeLast(2))
  }

  @Test
  fun `codex execs read-only from stdin, resume is a subcommand`() {
    val fresh = CliCommands.invocation(CliTool.CODEX, resume = null)
    assertEquals(listOf("exec", "--json"), fresh.arguments.take(2))
    assertTrue("sandbox_mode=read-only" in fresh.arguments)
    assertEquals("-", fresh.arguments.last())
    assertTrue(fresh.isWindowsAppsHidden)
    val resumed = CliCommands.invocation(CliTool.CODEX, id).arguments
    assertEquals(listOf("exec", "resume"), resumed.take(2))
    assertEquals(listOf("abc", "-"), resumed.takeLast(2))
  }

  @Test
  fun `opencode denies everything but reading through its config`() {
    val invocation = CliCommands.invocation(CliTool.OPENCODE, id)
    assertEquals(listOf("run", "--format", "json", "--session", "abc"), invocation.arguments)
    val config = invocation.environment.getValue("OPENCODE_CONFIG_CONTENT")
    val permission = JsonParser.parseString(config).asJsonObject.getAsJsonObject("permission")
    assertEquals("deny", permission.get("*").asString)
    assertEquals("deny", permission.get("edit").asString)
    assertEquals("deny", permission.get("bash").asString)
    assertEquals("allow", permission.get("read").asString)
  }

  @Test
  fun `copilot only sees view, grep and glob`() {
    val arguments = CliCommands.invocation(CliTool.COPILOT, id).arguments
    assertTrue("--available-tools=view,grep,glob" in arguments)
    assertTrue("--deny-tool=write" in arguments)
    assertEquals("--resume=abc", arguments.last())
  }

  @Test
  fun `gemini streams json and resumes by id`() {
    val arguments = CliCommands.invocation(CliTool.GEMINI, id).arguments
    assertEquals(listOf("--output-format", "stream-json"), arguments.take(2))
    assertEquals(listOf("--resume", "abc"), arguments.takeLast(2))
  }

  @Test
  fun `every cli has a parser`() {
    CliTool.entries.forEach { CliCommands.parser(it, projectRoot = "/p") }
  }

  @Test
  fun `windows apps folders are dropped from path`() {
    val path = """C:\a;C:\Users\x\AppData\Local\Microsoft\WindowsApps;C:\b"""
    assertEquals("""C:\a;C:\b""", CliCommands.pathWithoutWindowsApps(path, separator = ";"))
  }
}
