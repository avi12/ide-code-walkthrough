package dev.avi.walkthrough.pade

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class PadePathsTest {
  @Test
  fun `two spellings of one Windows folder are the same`() {
    assertTrue(PadePaths.isSame("""C:\Repositories\Avi\pade\""", "c:/repositories/avi/pade", isCaseInsensitive = true))
  }

  @Test
  fun `case matters where the file system keeps it`() {
    assertFalse(PadePaths.isSame("/home/avi/Pade", "/home/avi/pade", isCaseInsensitive = false))
  }

  @Test
  fun `a project folder name replaces every non alphanumeric unit`() {
    assertEquals(
      "C--repositories-avi-ide-code-walkthrough",
      PadePaths.claudeProjectName("""C:\repositories\avi\ide-code-walkthrough""")
    )
  }

  @Test
  fun `a character outside the basic plane becomes one dash per UTF-16 unit`() {
    assertEquals("C-----", PadePaths.claudeProjectName("C:\\\u00e9\uD83D\uDE00"))
  }

  @Test
  fun `a long project folder name is cut and suffixed with Claude's hash`() {
    val path = "C:\\" + "a".repeat(205) + "\\é😀"

    assertEquals("C--" + "a".repeat(197) + "-tjwkj8", PadePaths.claudeProjectName(path))
  }

  @Test
  fun `PADE's executables are recognized and others are not`() {
    val padeNames = listOf("pade.exe", "PADE-0.0.3.exe", "pade-pty-host-d442519e10aa0a5a.exe", "pade")
    val otherNames = listOf("webstorm64.exe", "padel.exe", "pade-hook-sink.exe", "cmd.exe")

    assertTrue(padeNames.all(PadePaths::isPadeExecutable))
    assertTrue(otherNames.none(PadePaths::isPadeExecutable))
  }
}
