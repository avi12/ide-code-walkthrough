package dev.avi.walkthrough.agent

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

internal class ToolActivityTest {
  private val activity = ToolActivity("""C:\work\app\""")

  @Test
  fun `paths inside the project are shown relative, case-insensitively`() {
    assertEquals("src/Main.kt", activity.relative("""c:\Work\app\src\Main.kt"""))
    assertEquals("the project", activity.relative("""C:\work\app"""))
    assertEquals("D:/other/x.kt", activity.relative("""D:\other\x.kt"""))
    assertEquals("src/x.kt", activity.relative("src/x.kt"))
  }

  @Test
  fun `progress lines`() {
    assertEquals("Reading src/a.kt", activity.reading("""C:\work\app\src\a.kt"""))
    assertEquals("Reading a file", activity.reading(null))
    assertEquals("Searching for fooBar", activity.searching("fooBar"))
    assertEquals("Listing files", activity.listing(null))
    assertEquals("Using web_fetch", activity.using("web_fetch"))
  }

  @Test
  fun `long or multi-line text is shortened`() {
    assertEquals("Running echo a…", activity.running("echo a\necho b"))
    val long = "x".repeat(200)
    assertEquals("Searching for " + "x".repeat(80) + "…", activity.searching(long))
  }
}
