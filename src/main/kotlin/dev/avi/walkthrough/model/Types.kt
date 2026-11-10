package dev.avi.walkthrough.model

/** An agent CLI's own conversation id, passed back to resume that conversation. */
@JvmInline
internal value class SessionId(
  val value: String
)

/** An Edge Read Aloud voice short name, such as `en-US-AriaNeural`. */
@JvmInline
internal value class VoiceName(
  val value: String
) {
  companion object {
    val DEFAULT = VoiceName("en-US-AriaNeural")
  }
}

/** A speaking rate offset in percent, -50..100 (0 is the voice's normal speed). */
@JvmInline
internal value class RatePercent(
  val value: Int
) {
  init {
    require(value in MINIMUM..MAXIMUM) { "Rate $value is outside $MINIMUM..$MAXIMUM" }
  }

  companion object {
    const val MINIMUM = -50
    const val MAXIMUM = 100
    val NORMAL = RatePercent(0)
  }
}

/** A path relative to the project root, always with forward slashes. */
@JvmInline
internal value class ProjectPath(
  val value: String
)

/** A 1-based, inclusive line range. */
internal data class LineRange(
  val start: Int,
  val end: Int
) {
  init {
    require(start >= 1 && end >= start) { "Invalid line range $start..$end" }
  }
}

/** A chat turn's id, unique within one project's chat. */
@JvmInline
internal value class TurnId(
  val value: Int
)
