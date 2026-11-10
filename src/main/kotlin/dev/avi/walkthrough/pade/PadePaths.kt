package dev.avi.walkthrough.pade

import kotlin.math.absoluteValue

/** Path spelling rules shared with PADE (`util::comparable_path`, `util::encode_project`). */
internal object PadePaths {
  /** Claude Code cuts a project folder name this long and appends a hash of the path. */
  private const val MAXIMUM_PROJECT_NAME = 200
  private const val BASE_36 = 36
  private const val SEPARATOR = '-'

  /**
   * A path's spelling-independent form: forward slashes, no trailing slash, lowercased when the file system ignores
   * case. The one rule every "is this the same folder" check reads.
   */
  fun comparable(
    path: String,
    isCaseInsensitive: Boolean
  ): String {
    val trimmed = path.replace('\\', '/').trimEnd('/')
    if (isCaseInsensitive) {
      return trimmed.lowercase()
    }
    return trimmed
  }

  fun isSame(
    left: String,
    right: String,
    isCaseInsensitive: Boolean
  ) = comparable(left, isCaseInsensitive) == comparable(right, isCaseInsensitive)

  /**
   * The folder name Claude Code stores a project's transcripts under (`~/.claude/projects/<name>`): every UTF-16 unit
   * that is not an ASCII letter or digit becomes `-`, and a name past 200 characters is cut and suffixed with the
   * base-36 Java string hash of the path. Ported from PADE's `encode_project`.
   */
  fun claudeProjectName(path: String): String {
    val encoded =
      buildString(path.length) {
        for (unit in path) {
          val isKept = unit.isAsciiLetterOrDigit()
          append(unit.takeIf { isKept } ?: SEPARATOR)
        }
      }
    val isShortEnough = encoded.length <= MAXIMUM_PROJECT_NAME
    if (isShortEnough) {
      return encoded
    }
    val hash =
      path
        .hashCode()
        .toLong()
        .absoluteValue
        .toString(BASE_36)
    return "${encoded.take(MAXIMUM_PROJECT_NAME)}$SEPARATOR$hash"
  }

  /**
   * Whether an executable file name is PADE's: `pade.exe` (installed or dev), the portable `PADE-<version>.exe`, or
   * the PTY host's `pade-pty-host-<build>` copy that runs the agent terminals.
   */
  fun isPadeExecutable(fileName: String) = PADE_EXECUTABLE.matches(fileName.lowercase())

  private val PADE_EXECUTABLE = Regex("""^(pade(-\d+(\.\d+)*)?|pade-pty-host-[0-9a-f]+)(\.exe)?$""")

  private fun Char.isAsciiLetterOrDigit() = this in 'a'..'z' || this in 'A'..'Z' || this in '0'..'9'
}
