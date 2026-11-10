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

/** Which agent CLIs are installed, and the backend that runs each. Detection is cached briefly. */
internal object AgentRegistry {
  private val CACHE_LIFETIME_NANOS = TimeUnit.SECONDS.toNanos(30)

  private val lock = Any()
  private var cached: Map<AgentKind, Path> = emptyMap()
  private var cachedAt: Long? = null

  /** The installed CLIs in [AgentKind] order. */
  fun installed(): List<AgentKind> = locations().keys.toList()

  fun backend(kind: AgentKind): AgentBackend = CliAgentBackend(kind) { locations()[kind] }

  /** Fixed: that agent if installed. Auto: [preferred] if installed, else the first installed one. */
  fun resolve(
    choice: AgentChoice,
    preferred: AgentKind?
  ): AgentBackend? {
    val available = installed()
    val kind =
      when (choice) {
        is AgentChoice.Fixed -> choice.kind.takeIf { it in available }
        AgentChoice.Auto -> preferred?.takeIf { it in available } ?: available.firstOrNull()
      }
    return kind?.let { backend(it) }
  }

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
      .mapNotNull { kind -> locator.find(kind.executable)?.let { kind to it } }
      .toMap()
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
