package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.ProjectPath
import java.io.IOException
import java.io.UncheckedIOException
import java.nio.file.FileSystems
import java.nio.file.FileVisitResult
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.PathMatcher
import java.nio.file.SimpleFileVisitor
import java.nio.file.attribute.BasicFileAttributes
import java.util.regex.PatternSyntaxException
import kotlin.io.path.isDirectory
import kotlin.io.path.name

/** What a tool call showed the model, and the progress line for the chat. */
internal data class ToolResult(
  val call: ToolCall,
  val progress: String,
  val text: String
)

private const val BYTES_PER_MEGABYTE = 1024L * 1024

/** How much a tool may show the model, so one call cannot flood the conversation. */
internal data class ToolLimits(
  val maxReadLines: Int = 300,
  val maxListEntries: Int = 200,
  val maxMatches: Int = 60,
  val maxFilesSearched: Int = 5000,
  val maxFileBytes: Long = BYTES_PER_MEGABYTE,
  val maxLineLength: Int = 240,
  val maxResultLength: Int = 16_000
)

/** Runs [ToolCall]s read-only within a [ProjectScope], every result capped by [limits]. */
internal class ProjectTools(
  root: Path,
  private val limits: ToolLimits = ToolLimits()
) {
  private val scope = ProjectScope(root, limits.maxFileBytes)
  private val activity = ToolActivity(scope.root.toString())

  fun run(call: ToolCall): ToolResult =
    when (call) {
      is ToolCall.ListDirectory -> {
        ToolResult(call, activity.listing(call.directory?.value ?: scope.root.toString()), cap(list(call.directory)))
      }

      is ToolCall.ReadFile -> {
        ToolResult(call, activity.reading(call.path.value), cap(read(call)))
      }

      is ToolCall.Search -> {
        ToolResult(call, activity.searching(call.pattern), cap(search(call)))
      }
    }

  private fun list(directory: ProjectPath?): String {
    val folder =
      when (val resolved = scope.resolve(directory)) {
        is Resolved.Inside -> resolved.path
        is Resolved.Refused -> return resolved.reason
      }
    if (!folder.isDirectory()) {
      return "Not a folder: ${scope.display(directory)}"
    }
    val children =
      try {
        Files.list(folder).use { stream -> stream.filter { !scope.isSkipped(it) }.toList() }
      } catch (exception: IOException) {
        return "Could not list ${scope.display(directory)}: ${exception.message}"
      } catch (exception: UncheckedIOException) {
        return "Could not list ${scope.display(directory)}: ${exception.message}"
      }
    val names = children.map(::entryName).sorted()
    val shown = names.take(limits.maxListEntries)
    val more = names.size - shown.size
    return shown.joinToString("\n").ifEmpty { "(empty)" } + footer(isShown = more > 0) { "… and $more more" }
  }

  private fun entryName(path: Path) =
    if (path.isDirectory()) {
      "${path.name}/"
    } else {
      path.name
    }

  private fun read(call: ToolCall.ReadFile): String {
    val file =
      when (val resolved = scope.resolve(call.path)) {
        is Resolved.Inside -> resolved.path
        is Resolved.Refused -> return resolved.reason
      }
    val lines =
      when (val text = scope.readText(file)) {
        is FileText.Lines -> text.lines
        is FileText.Unreadable -> return "${call.path.value}: ${text.reason}"
      }
    if (lines.isEmpty()) {
      return "${call.path.value} is empty"
    }
    val first = (call.lines?.start ?: 1).coerceAtMost(lines.size)
    val requestedLast = minOf(call.lines?.end ?: lines.size, lines.size)
    val last = minOf(requestedLast, first + limits.maxReadLines - 1)
    val numbered = (first..last).joinToString("\n") { "$it| ${clip(lines[it - 1])}" }
    val more =
      footer(isShown = last < requestedLast) { "… (${lines.size} lines in all; read from line ${last + 1} for more)" }
    return "${call.path.value} lines $first-$last of ${lines.size}\n$numbered$more"
  }

  private fun search(call: ToolCall.Search): String {
    val visitor = SearchVisitor(pattern = pattern(call.pattern), glob = call.glob?.let(::glob))
    try {
      Files.walkFileTree(scope.root, visitor)
    } catch (exception: IOException) {
      return "The search stopped: ${exception.message}"
    }
    val matches = visitor.matches
    if (matches.isEmpty()) {
      return "No matches for ${call.pattern}"
    }
    val isFull = matches.size >= limits.maxMatches
    return matches.joinToString("\n") + footer(isShown = isFull) { "… (stopped at ${limits.maxMatches} matches)" }
  }

  /** Walks the scope for lines that match, skipping what the scope skips and stopping at the limits. */
  private inner class SearchVisitor(
    private val pattern: Regex,
    private val glob: Glob?
  ) : SimpleFileVisitor<Path>() {
    val matches = mutableListOf<String>()
    private var filesSearched = 0

    override fun preVisitDirectory(
      directory: Path,
      attributes: BasicFileAttributes
    ): FileVisitResult {
      val isSkipped = directory != scope.root && scope.isSkipped(directory)
      return if (isSkipped) {
        FileVisitResult.SKIP_SUBTREE
      } else {
        FileVisitResult.CONTINUE
      }
    }

    override fun visitFile(
      file: Path,
      attributes: BasicFileAttributes
    ): FileVisitResult {
      val isCandidate = attributes.isRegularFile && !scope.isSkipped(file) && glob?.matches(file) != false
      if (isCandidate) {
        filesSearched++
        matches += matchesIn(file)
      }
      val isDone = matches.size >= limits.maxMatches || filesSearched >= limits.maxFilesSearched
      return if (isDone) {
        FileVisitResult.TERMINATE
      } else {
        FileVisitResult.CONTINUE
      }
    }

    override fun visitFileFailed(
      file: Path,
      exception: IOException
    ): FileVisitResult = FileVisitResult.CONTINUE

    private fun matchesIn(file: Path): List<String> {
      val lines = (scope.readText(file) as? FileText.Lines)?.lines ?: return emptyList()
      val relative = scope.relative(file)
      return lines
        .asSequence()
        .withIndex()
        .filter { pattern.containsMatchIn(it.value) }
        .take(limits.maxMatches - matches.size)
        .map { "$relative:${it.index + 1}: ${clip(it.value.trim())}" }
        .toList()
    }
  }

  /** A glob with a slash matches the project path, one without matches the file name. */
  private inner class Glob(
    private val matcher: PathMatcher,
    private val isPathGlob: Boolean
  ) {
    fun matches(file: Path): Boolean {
      val target =
        if (isPathGlob) {
          scope.root.relativize(file)
        } else {
          file.fileName
        }
      return matcher.matches(target)
    }
  }

  private fun glob(pattern: String): Glob? =
    try {
      Glob(matcher = FileSystems.getDefault().getPathMatcher("glob:$pattern"), isPathGlob = '/' in pattern)
    } catch (ignored: IllegalArgumentException) {
      null
    }

  /** The pattern as a regular expression, or as plain text when it is not a valid one. */
  private fun pattern(text: String): Regex =
    try {
      Regex(text)
    } catch (ignored: PatternSyntaxException) {
      Regex(Regex.escape(text))
    }

  private fun footer(
    isShown: Boolean,
    text: () -> String
  ) = if (isShown) {
    "\n${text()}"
  } else {
    ""
  }

  private fun clip(line: String): String {
    val isLong = line.length > limits.maxLineLength
    return if (isLong) {
      line.take(limits.maxLineLength) + "…"
    } else {
      line
    }
  }

  private fun cap(text: String): String {
    val isLong = text.length > limits.maxResultLength
    val cut = footer(isShown = isLong) { "… (cut to ${limits.maxResultLength} characters)" }
    return text.take(limits.maxResultLength) + cut
  }
}
