package dev.avi.walkthrough.model

/** One stop of a walkthrough: a code range and what it means. */
internal data class WalkthroughStep(
  val file: ProjectPath,
  val lines: LineRange,
  val title: String,
  val explanation: String,
  val mermaid: String?,
  val narration: String,
  val area: AreaName? = AreaName.inferred(file),
  /** The lines to light up while each sentence of [narration] is spoken, in order; may be empty. */
  val focus: List<LineRange> = emptyList()
)

/** The answer to a "how does X work" question, walked from the entry point onwards. */
internal data class Walkthrough(
  val title: String,
  val summary: String,
  val steps: List<WalkthroughStep>
)

internal enum class Role { USER, AGENT }

/** One message in the chat. An agent turn may carry a walkthrough parsed out of its text. */
internal data class ChatTurn(
  val id: TurnId,
  val role: Role,
  val text: String,
  val walkthrough: Walkthrough?
)

/** Where the reader is: which walkthrough turn and which of its steps. */
internal data class StepCursor(
  val turn: TurnId,
  val stepIndex: Int
)
