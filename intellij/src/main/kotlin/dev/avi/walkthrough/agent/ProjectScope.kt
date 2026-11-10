package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.ProjectPath
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.CodingErrorAction
import java.nio.file.Files
import java.nio.file.Path
import kotlin.io.path.isDirectory
import kotlin.io.path.isRegularFile
import kotlin.io.path.name

/** Where a project path leads: a file or folder the tools may show, or why not. */
internal sealed interface Resolved {
  data class Inside(
    val path: Path
  ) : Resolved

  data class Refused(
    val reason: String
  ) : Resolved
}

/** A text file's lines, or why it is not shown. */
internal sealed interface FileText {
  data class Lines(
    val lines: List<String>
  ) : FileText

  data class Unreadable(
    val reason: String
  ) : FileText
}

/**
 * What the read-only tools may see of a project: only paths inside [root] (by the normalized path and, when it
 * exists, the real one, so a link cannot lead out), never build output, dependencies, VCS folders or binary files.
 */
internal class ProjectScope(
  root: Path,
  private val maxFileBytes: Long
) {
  val root: Path = root.toAbsolutePath().normalize()
  private val realRoot: Path by lazy { realPath(this.root) ?: this.root }

  fun resolve(path: ProjectPath?): Resolved {
    val target = path?.let { root.resolve(it.value).normalize() } ?: root
    if (!target.startsWith(root)) {
      return Resolved.Refused("${display(path)} is outside the project")
    }
    if (!Files.exists(target)) {
      return Resolved.Refused("${display(path)} does not exist")
    }
    val isLinkedOut = realPath(target)?.startsWith(realRoot) != true
    if (isLinkedOut) {
      return Resolved.Refused("${display(path)} is outside the project")
    }
    val isHidden = root.relativize(target).any { it.toString() in SKIPPED_NAMES }
    if (isHidden) {
      return Resolved.Refused("${display(path)} is in a folder the tools skip (build output, dependencies or VCS)")
    }
    return Resolved.Inside(target)
  }

  /** A folder the tools never enter, or a file kind they never show. */
  fun isSkipped(path: Path): Boolean {
    val name = path.name
    val isSkippedFolder = name in SKIPPED_NAMES && path.isDirectory()
    val isSkippedKind = name.substringAfterLast('.', "").lowercase() in SKIPPED_EXTENSIONS
    return isSkippedFolder || isSkippedKind
  }

  fun relative(file: Path): String = root.relativize(file).joinToString("/")

  fun display(path: ProjectPath?) = path?.value ?: "the project root"

  fun readText(file: Path): FileText {
    if (!file.isRegularFile()) {
      return FileText.Unreadable("not a file")
    }
    return try {
      val size = Files.size(file)
      if (size > maxFileBytes) {
        return FileText.Unreadable("too large to show ($size bytes)")
      }
      decode(Files.readAllBytes(file))
    } catch (exception: IOException) {
      FileText.Unreadable("could not be read (${exception.message})")
    }
  }

  private fun decode(bytes: ByteArray): FileText {
    if (isBinary(bytes)) {
      return FileText.Unreadable("a binary file")
    }
    return try {
      val text =
        Charsets.UTF_8
          .newDecoder()
          .onMalformedInput(CodingErrorAction.REPORT)
          .decode(ByteBuffer.wrap(bytes))
          .toString()
      val lines = FencedBlocks.lines(text)
      val hasFinalNewline = lines.last().isEmpty()
      FileText.Lines(
        if (hasFinalNewline) {
          lines.dropLast(1)
        } else {
          lines
        }
      )
    } catch (exception: CharacterCodingException) {
      FileText.Unreadable("not UTF-8 text (${exception.javaClass.simpleName})")
    }
  }

  private fun isBinary(bytes: ByteArray): Boolean {
    val sample = minOf(bytes.size, BINARY_SAMPLE_BYTES)
    return (0 until sample).any { bytes[it] == NUL }
  }

  private fun realPath(path: Path): Path? =
    try {
      path.toRealPath()
    } catch (ignored: IOException) {
      null
    }

  private companion object {
    const val BINARY_SAMPLE_BYTES = 8000
    const val NUL: Byte = 0

    val SKIPPED_NAMES =
      setOf(
        ".git",
        ".hg",
        ".svn",
        ".idea",
        ".gradle",
        ".venv",
        "venv",
        "__pycache__",
        "node_modules",
        "build",
        "out",
        "dist",
        "target",
        ".next",
        ".svelte-kit",
        ".output",
        "coverage"
      )

    val SKIPPED_EXTENSIONS =
      setOf(
        "png",
        "jpg",
        "jpeg",
        "gif",
        "webp",
        "ico",
        "bmp",
        "pdf",
        "zip",
        "jar",
        "class",
        "exe",
        "dll",
        "so",
        "dylib",
        "bin",
        "woff",
        "woff2",
        "ttf",
        "otf",
        "mp3",
        "mp4",
        "wav",
        "gz",
        "7z",
        "tar",
        "lock"
      )
  }
}
