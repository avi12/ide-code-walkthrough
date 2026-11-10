package dev.avi.walkthrough.agent

import com.intellij.execution.ExecutionException
import com.intellij.execution.configurations.GeneralCommandLine
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.diagnostic.logger
import com.intellij.openapi.util.SystemInfo
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.nio.charset.StandardCharsets
import java.nio.file.Path
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicBoolean

/** Runs one agent CLI as a child process: prompt on stdin, JSON lines on stdout. */
internal class CliAgentBackend(
  override val kind: AgentKind,
  private val tool: CliTool,
  private val executable: () -> Path?
) : AgentBackend {
  override fun start(
    request: AgentRequest,
    listener: AgentListener
  ): AgentRun {
    val run = CliRun(kind = kind, tool = tool, executable = executable(), request = request, listener = listener)
    ApplicationManager.getApplication().executeOnPooledThread { run.execute() }
    return run
  }
}

private class CliRun(
  private val kind: AgentKind,
  private val tool: CliTool,
  private val executable: Path?,
  private val request: AgentRequest,
  private val listener: AgentListener
) : AgentRun {
  private val isCancelled = AtomicBoolean(false)
  private val transcript = RunTranscript()
  private val stderr = StderrTail()

  @Volatile private var process: Process? = null

  override fun cancel() {
    isCancelled.set(true)
    process?.let { killTree(it) }
  }

  fun execute() {
    val started =
      try {
        commandLine().createProcess()
      } catch (exception: ExecutionException) {
        LOG.info("Could not start ${kind.displayName}", exception)
        emit(transcript.end(ProcessEnd.LaunchFailed("Could not start ${kind.displayName}: ${exception.message}")))
        return
      }
    process = started
    if (isCancelled.get()) {
      killTree(started)
    }
    val stderrDrained = ApplicationManager.getApplication().executeOnPooledThread { stderr.drain(started.errorStream) }
    writePrompt(started)
    readLines(started)
    val exitCode = started.waitFor()
    awaitQuietly(stderrDrained)
    val end =
      if (isCancelled.get()) {
        ProcessEnd.Cancelled
      } else {
        ProcessEnd.Exited(exitCode, stderr.text())
      }
    emit(transcript.end(end))
  }

  private fun commandLine(): GeneralCommandLine {
    val invocation = CliCommands.invocation(tool, request.resumeSessionId, request.model, request.effort)
    val program = executable ?: Path.of(tool.executable)
    val commandLine =
      GeneralCommandLine(ExecutableLocator.launchCommand(program, invocation.arguments))
        .withWorkingDirectory(request.projectRoot)
        .withCharset(StandardCharsets.UTF_8)
        .withParentEnvironmentType(GeneralCommandLine.ParentEnvironmentType.CONSOLE)
        .withEnvironment(invocation.environment)
    val isPathFiltered = invocation.isWindowsAppsHidden && SystemInfo.isWindows
    if (isPathFiltered) {
      val path = commandLine.parentEnvironment["PATH"] ?: System.getenv("PATH").orEmpty()
      commandLine.withEnvironment("PATH", CliCommands.pathWithoutWindowsApps(path, File.pathSeparator))
    }
    return commandLine
  }

  private fun writePrompt(started: Process) {
    try {
      started.outputStream.use { it.write(request.prompt.toByteArray(StandardCharsets.UTF_8)) }
    } catch (exception: IOException) {
      LOG.info("${kind.displayName} closed stdin early", exception)
    }
  }

  private fun readLines(started: Process) {
    val parser = CliCommands.parser(tool, request.projectRoot.toString())
    try {
      started.inputStream.bufferedReader(StandardCharsets.UTF_8).useLines { lines ->
        lines.forEach { line -> emit(parser.parse(line).flatMap { transcript.accept(it) }) }
      }
    } catch (exception: IOException) {
      LOG.info("${kind.displayName} output ended", exception)
    }
  }

  private fun awaitQuietly(task: Future<*>) {
    try {
      task.get(STDERR_GRACE_SECONDS, TimeUnit.SECONDS)
    } catch (exception: TimeoutException) {
      LOG.debug("stderr still open", exception)
    } catch (exception: java.util.concurrent.ExecutionException) {
      LOG.debug("stderr reader failed", exception)
    }
  }

  private fun emit(events: List<AgentEvent>) {
    events.forEach { listener.onEvent(it) }
  }

  private fun killTree(target: Process) {
    target.toHandle().descendants().forEach { it.destroyForcibly() }
    target.destroyForcibly()
  }

  private companion object {
    val LOG = logger<CliAgentBackend>()
    const val STDERR_GRACE_SECONDS = 2L
  }
}

/** Keeps the end of the CLI's stderr, without color codes, to explain a failed run. */
private class StderrTail {
  private val buffer = StringBuilder()

  fun drain(stream: InputStream) {
    try {
      stream.bufferedReader(StandardCharsets.UTF_8).useLines { lines -> lines.forEach { append(it) } }
    } catch (exception: IOException) {
      logger<StderrTail>().debug("stderr closed", exception)
    }
  }

  fun text() = synchronized(buffer) { buffer.toString() }

  private fun append(line: String) {
    synchronized(buffer) {
      buffer.append(ANSI_ESCAPE.replace(line, "")).append('\n')
      val overflow = buffer.length - MAX_LENGTH
      if (overflow > 0) {
        buffer.delete(0, overflow)
      }
    }
  }

  private companion object {
    const val MAX_LENGTH = 4000
    val ANSI_ESCAPE = Regex("\u001B\\[[0-9;?]*[A-Za-z]")
  }
}
