package dev.avi.walkthrough.agent

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.nio.file.Path

internal class ExecutableLocatorTest {
  private val links = Path.of("C:/Users/me/AppData/Local/Microsoft/WinGet/Links")
  private val npm = Path.of("C:/Users/me/AppData/Roaming/npm")
  private val packages = Path.of("C:/Users/me/AppData/Local/Microsoft/WinGet/Packages")
  private val copilotPackage = packages.resolve("GitHub.Copilot_Microsoft.Winget.Source_8wekyb3d8bbwe")

  private fun locator(
    files: Set<Path>,
    isWindows: Boolean = true
  ) = ExecutableLocator(
    SearchEnvironment(isWindows = isWindows, directories = listOf(links, npm), packageRoots = listOf(packages)),
    isFile = { it in files },
    children = { folder -> listOf(copilotPackage, packages.resolve("Other.Tool")).filter { folder == packages } }
  )

  @Test
  fun `finds an exe on the path`() {
    val claude = links.resolve("claude.exe")
    assertEquals(claude, locator(setOf(claude)).find("claude"))
  }

  @Test
  fun `path order first, then exe before a cmd shim, and ps1 shims are found`() {
    val exe = npm.resolve("gemini.exe")
    val cmd = links.resolve("gemini.cmd")
    assertEquals(cmd, locator(setOf(cmd, exe)).find("gemini"))
    val sameFolderExe = links.resolve("gemini.exe")
    assertEquals(sameFolderExe, locator(setOf(cmd, sameFolderExe)).find("gemini"))
    assertEquals(cmd, locator(setOf(cmd)).find("gemini"))
    val ps1 = npm.resolve("gemini.ps1")
    assertEquals(ps1, locator(setOf(ps1)).find("gemini"))
  }

  @Test
  fun `finds a winget package folder named after the tool`() {
    val copilot = copilotPackage.resolve("copilot.exe")
    assertEquals(copilot, locator(setOf(copilot)).find("copilot"))
  }

  @Test
  fun `bare names off windows, nothing when missing`() {
    val bare = links.resolve("codex")
    assertEquals(bare, locator(setOf(bare), isWindows = false).find("codex"))
    assertNull(locator(setOf(bare)).find("codex"))
    assertNull(locator(emptySet()).find("opencode"))
  }

  @Test
  fun `powershell shims launch through powershell`() {
    val script = npm.resolve("gemini.ps1")
    val command = ExecutableLocator.launchCommand(script, listOf("--x"))
    assertEquals(listOf("powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File"), command.take(5))
    assertEquals(listOf(script.toString(), "--x"), command.takeLast(2))
    val exe = links.resolve("claude.exe")
    assertEquals(listOf(exe.toString(), "-p"), ExecutableLocator.launchCommand(exe, listOf("-p")))
  }

  @Test
  fun `windows extra folders include winget links and npm`() {
    val variables = mapOf("LOCALAPPDATA" to "C:/L", "APPDATA" to "C:/R")
    val folders = ExecutableLocator.extraDirectories(Path.of("C:/home"), variables::get, isWindows = true)
    assertEquals(true, Path.of("C:/L/Microsoft/WinGet/Links") in folders)
    assertEquals(true, Path.of("C:/R/npm") in folders)
    assertEquals(
      listOf(Path.of("C:/L/Microsoft/WinGet/Packages")),
      ExecutableLocator.packageRoots(variables::get, true)
    )
  }
}
