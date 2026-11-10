package dev.avi.walkthrough.ui

import dev.avi.walkthrough.ReplyTarget
import dev.avi.walkthrough.SessionSnapshot
import dev.avi.walkthrough.model.ChatTurn
import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ProjectPath
import dev.avi.walkthrough.model.Role
import dev.avi.walkthrough.model.StepCursor
import dev.avi.walkthrough.model.TurnId
import dev.avi.walkthrough.model.Walkthrough

/** What the chat page renders; serialized as is to JSON. */
internal data class ChatView(
  val turns: List<TurnView>,
  val cursor: StepCursor?,
  val stepCount: Int,
  val currentStepTitle: String?,
  val isBusy: Boolean,
  val progress: String?,
  val streamingText: String,
  val agentName: String?,
  val canReplyToPade: Boolean,
  val replyTarget: ReplyTarget,
  val isMicEnabled: Boolean
)

internal data class TurnView(
  val id: TurnId,
  val role: Role,
  val text: String,
  val walkthrough: WalkthroughView?
)

internal data class WalkthroughView(
  val title: String,
  val summary: String,
  val steps: List<StepLinkView>
)

internal data class StepLinkView(
  val title: String,
  val location: String
)

internal data class FocusPromptView(
  val text: String?
)

/** The user's reply-target choice, and whether replying to PADE is possible right now. */
internal data class ReplyRouting(
  val chosen: ReplyTarget,
  val canReplyToPade: Boolean
) {
  /** PADE only when it is chosen and reachable; otherwise the plugin's own chat. */
  val effective
    get() =
      if (canReplyToPade) {
        chosen
      } else {
        ReplyTarget.CHAT
      }

  companion object {
    fun of(
      snapshot: SessionSnapshot,
      chosen: ReplyTarget,
      isPadeReplyEnabled: Boolean
    ): ReplyRouting {
      val canReplyToPade = snapshot.padeLink != null && isPadeReplyEnabled
      return ReplyRouting(chosen = chosen, canReplyToPade = canReplyToPade)
    }
  }
}

internal object StepLocation {
  /** `src/App.kt:10-24`, or `src/App.kt:10` for one line. */
  fun format(
    file: ProjectPath,
    lines: LineRange
  ): String {
    val isOneLine = lines.start == lines.end
    val span =
      if (isOneLine) {
        "${lines.start}"
      } else {
        "${lines.start}-${lines.end}"
      }
    return "${file.value}:$span"
  }
}

internal object ChatViews {
  fun from(
    snapshot: SessionSnapshot,
    routing: ReplyRouting,
    isMicEnabled: Boolean
  ) = ChatView(
    turns = snapshot.turns.map(::turnView),
    cursor = snapshot.cursor,
    stepCount = snapshot.stepCount,
    currentStepTitle = snapshot.currentStep?.title,
    isBusy = snapshot.isBusy,
    progress = snapshot.progress,
    streamingText = snapshot.streamingText,
    agentName = snapshot.agentName,
    canReplyToPade = routing.canReplyToPade,
    replyTarget = routing.effective,
    isMicEnabled = isMicEnabled
  )

  private fun turnView(turn: ChatTurn) =
    TurnView(
      id = turn.id,
      role = turn.role,
      text = turn.text,
      walkthrough = turn.walkthrough?.let(::walkthroughView)
    )

  private fun walkthroughView(walkthrough: Walkthrough) =
    WalkthroughView(
      title = walkthrough.title,
      summary = walkthrough.summary,
      steps =
        walkthrough.steps.map {
          StepLinkView(
            title = it.title,
            location = StepLocation.format(it.file, it.lines)
          )
        }
    )
}
