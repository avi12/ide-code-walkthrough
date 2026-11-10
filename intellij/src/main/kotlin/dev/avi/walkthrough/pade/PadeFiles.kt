package dev.avi.walkthrough.pade

import java.io.IOException
import java.io.Reader
import java.nio.file.Files
import java.nio.file.InvalidPathException
import java.nio.file.Path
import java.time.Instant
import kotlin.io.path.extension
import kotlin.io.path.isDirectory
import kotlin.io.path.isRegularFile

/** Bounded, failure-tolerant reads of the small files PADE and the agents leave: an unreadable file is just absent. */
internal object PadeFiles {
  private const val JSON_EXTENSION = "json"
  private const val MAXIMUM_SMALL_FILE_BYTES = 64 * 1024L

  /** A Codex `session_meta` line carries the whole base prompt; past this it is not a rollout worth reading. */
  private const val MAXIMUM_FIRST_LINE_CHARACTERS = 1024 * 1024
  private const val END_OF_STREAM = -1

  fun jsonFiles(directory: Path): List<Path> {
    if (!directory.isDirectory()) {
      return emptyList()
    }
    return try {
      Files.list(directory).use { paths ->
        paths.filter { it.extension == JSON_EXTENSION && it.isRegularFile() }.toList()
      }
    } catch (_: IOException) {
      emptyList()
    }
  }

  fun readSmall(file: Path): String? {
    try {
      val isSmall = Files.isRegularFile(file) && Files.size(file) <= MAXIMUM_SMALL_FILE_BYTES
      if (!isSmall) {
        return null
      }
      return Files.readString(file)
    } catch (_: IOException) {
      return null
    }
  }

  fun firstLine(file: Path): String? =
    try {
      Files.newBufferedReader(file).use(::readFirstLine)
    } catch (_: IOException) {
      null
    }

  fun modifiedAt(file: Path): Instant =
    try {
      Files.getLastModifiedTime(file).toInstant()
    } catch (_: IOException) {
      Instant.EPOCH
    }

  fun pathOf(text: String): Path? =
    try {
      Path.of(text)
    } catch (_: InvalidPathException) {
      null
    }

  private fun readFirstLine(reader: Reader): String? {
    val line = StringBuilder()
    while (line.length < MAXIMUM_FIRST_LINE_CHARACTERS) {
      val character = reader.read()
      val isLineEnd = character == END_OF_STREAM || character == '\n'.code
      if (isLineEnd) {
        return line.toString().takeIf { it.isNotEmpty() }
      }
      line.append(character.toChar())
    }
    return null
  }
}
