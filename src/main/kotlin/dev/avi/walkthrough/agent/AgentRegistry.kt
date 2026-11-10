package dev.avi.walkthrough.agent

import com.intellij.execution.configurations.PathEnvironmentVariableUtil
import com.intellij.openapi.util.SystemInfo
import com.intellij.util.EnvironmentUtil
import dev.avi.walkthrough.AgentChoice
import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.TimeUnit
import kotlin.io.path.isDirectory
import kotlin.io.path.isRegularFile
import kotlin.io.path.listDirectoryEntries

/** Which agent CLIs are installed, and the backend that runs each agent. Detection is cached briefly. */
internal object AgentRegistry {
  private val CACHE_LIFETIME_NANOS = TimeUnit.SECONDS.toNanos(30)

  private val lock = Any()
  private var cached: Map<AgentKind, Path> = emptyMap()
  private var cachedAt: Long? = null

  /** The installed CLIs in [AgentKind] order. */
  fun installed(): List<AgentKind> = locations().keys.toList()

  fun backend(kind: AgentKind): AgentBackend =
    when (val launch = kind.launch) {
      is AgentLaunch.Cli -> CliAgentBackend(kind = kind, tool = launch.tool) { locations()[kind] }
      AgentLaunch.WebService -> MicrosoftCopilotBackend(kind)
      is AgentLaunch.Api -> ApiAgentBackend(kind = kind, provider = launch.provider)
    }

  /**
   * Fixed: that agent if installed (a web service always is). Auto: [preferred] if installed, else the first
   * installed CLI. Auto never picks a web service: Microsoft Copilot sends the project's code to a consumer
   * service and spends a small daily allowance, so it runs only when the user names it.
   */
  fun resolve(
    choice: AgentChoice,
    preferred: AgentKind?
  ): AgentBackend? = choose(choice = choice, preferred = preferred, installed = installed())?.let { backend(it) }

  /** [resolve]'s choice among the [installed] CLIs, without detecting them. */
  fun choose(
    choice: AgentChoice,
    preferred: AgentKind?,
    installed: List<AgentKind>
  ): AgentKind? =
    when (choice) {
      is AgentChoice.Fixed -> choice.kind.takeIf { isReachable(it, installed) }
      AgentChoice.Auto -> preferred?.takeIf { it in installed } ?: installed.firstOrNull()
    }

  private fun isReachable(
    kind: AgentKind,
    installed: List<AgentKind>
  ) = kind.launch !is AgentLaunch.Cli || kind in installed

  /** Forgets the cached detection, for after the user installs a CLI. */
  fun refresh() {
    synchronized(lock) { cachedAt = null }
  }

  private fun locations(): Map<AgentKind, Path> {
    val now = System.nanoTime()
    synchronized(lock) {
      val stamp = cachedAt
      val isFresh = stamp != null && now - stamp < CACHE_LIFETIME_NANOS
      if (isFresh) {
        return cached
      }
    }
    val found = detect()
    synchronized(lock) {
      cached = found
      cachedAt = now
    }
    return found
  }

  private fun detect(): Map<AgentKind, Path> {
    val locator = ExecutableLocator(searchEnvironment(), isFile = { it.isRegularFile() }, children = ::subdirectories)
    return AgentKind.entries
      .mapNotNull { kind ->
        val tool = (kind.launch as? AgentLaunch.Cli)?.tool ?: return@mapNotNull null
        locator.find(tool.executable)?.let { kind to it }
      }.toMap()
  }

  private fun searchEnvironment(): SearchEnvironment {
    val pathEntries =
      PathEnvironmentVariableUtil
        .getPathDirs(EnvironmentUtil.getValue("PATH").orEmpty())
        .mapNotNull { runCatching { Path.of(it.trim('"')) }.getOrNull() }
    val home = Path.of(System.getProperty("user.home"))
    val extra = ExecutableLocator.extraDirectories(home, EnvironmentUtil::getValue, SystemInfo.isWindows)
    return SearchEnvironment(
      isWindows = SystemInfo.isWindows,
      directories = (pathEntries + extra).distinct(),
      packageRoots = ExecutableLocator.packageRoots(EnvironmentUtil::getValue, SystemInfo.isWindows)
    )
  }

  private fun subdirectories(root: Path): List<Path> {
    if (!root.isDirectory()) {
      return emptyList()
    }
    return try {
      root.listDirectoryEntries().filter { Files.isDirectory(it) }
    } catch (ignored: IOException) {
      emptyList()
    }
  }
}
