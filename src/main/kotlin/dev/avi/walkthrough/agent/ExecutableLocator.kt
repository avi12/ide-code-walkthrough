package dev.avi.walkthrough.agent

import java.nio.file.Path

/** Where the search for CLIs looks, captured once so the lookup itself is pure. */
internal data class SearchEnvironment(
  val isWindows: Boolean,
  /** PATH entries first, then the usual install folders the IDE's PATH may lack. */
  val directories: List<Path>,
  /** Folders with one subfolder per package, such as WinGet's `Packages`. */
  val packageRoots: List<Path>
)

/** Finds an executable by name, Windows shims (.exe, .cmd, .bat, .ps1) included. */
internal class ExecutableLocator(
  private val environment: SearchEnvironment,
  private val isFile: (Path) -> Boolean,
  private val children: (Path) -> List<Path>
) {
  fun find(name: String): Path? {
    val candidates = fileNames(name)
    val packageDirectories =
      environment.packageRoots.flatMap { root ->
        children(root).filter { it.fileName?.toString()?.contains(name, ignoreCase = true) == true }
      }
    return (environment.directories + packageDirectories)
      .asSequence()
      .flatMap { directory -> candidates.asSequence().map { directory.resolve(it) } }
      .firstOrNull(isFile)
  }

  private fun fileNames(name: String) =
    if (environment.isWindows) {
      WINDOWS_EXTENSIONS.map { name + it }
    } else {
      listOf(name)
    }

  companion object {
    val WINDOWS_EXTENSIONS = listOf(".exe", ".cmd", ".bat", ".ps1")

    /** The command line that starts [executable]: PowerShell shims go through `powershell -File`. */
    fun launchCommand(
      executable: Path,
      arguments: List<String>
    ): List<String> {
      val isPowerShellScript = executable.fileName?.toString()?.endsWith(".ps1", ignoreCase = true) == true
      val launcher =
        if (isPowerShellScript) {
          listOf("powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", executable.toString())
        } else {
          listOf(executable.toString())
        }
      return launcher + arguments
    }

    /** Folders CLIs install into that a GUI-launched IDE often lacks on PATH. */
    fun extraDirectories(
      home: Path,
      environmentVariable: (String) -> String?,
      isWindows: Boolean
    ): List<Path> {
      val common = listOf(home.resolve(".local/bin"), home.resolve(".opencode/bin"), home.resolve(".bun/bin"))
      if (!isWindows) {
        return common + listOf(Path.of("/opt/homebrew/bin"), Path.of("/usr/local/bin"), home.resolve(".npm-global/bin"))
      }
      val localAppData = environmentVariable("LOCALAPPDATA")?.let { Path.of(it) }
      val appData = environmentVariable("APPDATA")?.let { Path.of(it) }
      return common +
        listOfNotNull(
          localAppData?.resolve("Microsoft/WinGet/Links"),
          appData?.resolve("npm"),
          localAppData?.resolve("pnpm"),
          localAppData?.resolve("Programs/opencode")
        )
    }

    fun packageRoots(
      environmentVariable: (String) -> String?,
      isWindows: Boolean
    ): List<Path> {
      if (!isWindows) {
        return emptyList()
      }
      return listOfNotNull(
        environmentVariable("LOCALAPPDATA")?.let { Path.of(it).resolve("Microsoft/WinGet/Packages") }
      )
    }
  }
}
