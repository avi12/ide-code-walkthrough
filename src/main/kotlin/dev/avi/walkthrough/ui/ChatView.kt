package dev.avi.walkthrough.ui

import dev.avi.walkthrough.ReplyTarget
import dev.avi.walkthrough.SessionSnapshot
import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.agent.ModelCatalog
import dev.avi.walkthrough.model.ChatTurn
import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ModelId
import dev.avi.walkthrough.model.ProjectPath
import dev.avi.walkthrough.model.Role
import dev.avi.walkthrough.model.StepCursor
import dev.avi.walkthrough.model.TurnId
import dev.avi.walkthrough.model.Walkthrough
import dev.avi.walkthrough.voice.Caption
import dev.avi.walkthrough.voice.VoiceState
import dev.avi.walkthrough.voice.VoiceStatus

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
  val model: ModelView?,
  val canReplyToPade: Boolean,
  val replyTarget: ReplyTarget,
  val isMicEnabled: Boolean,
  val voice: VoiceView
)

/** The model picker beside the agent's name: what is chosen now ("" is the agent's default) and what to suggest. */
internal data class ModelView(
  val current: String,
  val suggestions: List<String>
) {
  companion object {
    /** Null for an agent that picks its own model, and before an agent is known. */
    fun of(
      kind: AgentKind?,
      chosen: ModelId?
    ): ModelView? {
      val isChoosable = kind != null && ModelCatalog.isChoosable(kind)
      return if (kind != null && isChoosable) {
        ModelView(current = chosen?.value.orEmpty(), suggestions = ModelCatalog.suggestions(kind).map { it.value })
      } else {
        null
      }
    }
  }
}

/** The voice conversation in the chat: whether the mic button toggles it, its state and its live captions. */
internal data class VoiceView(
  val isLive: Boolean,
  val state: VoiceState,
  val captions: List<Caption>,
  val error: String?
) {
  companion object {
    val OFF = VoiceView(isLive = false, state = VoiceState.IDLE, captions = emptyList(), error = null)

    fun of(
      status: VoiceStatus,
      isLive: Boolean
    ) = VoiceView(
      isLive = isLive,
      state = status.state,
      captions = status.captions,
      error = status.error
    )
  }
}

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
    isMicEnabled: Boolean,
    voice: VoiceView = VoiceView.OFF,
    chosenModel: ModelId? = null
  ) = ChatView(
    turns = snapshot.turns.map(::turnView),
    cursor = snapshot.cursor,
    stepCount = snapshot.stepCount,
    currentStepTitle = snapshot.currentStep?.title,
    isBusy = snapshot.isBusy,
    progress = snapshot.progress,
    streamingText = snapshot.streamingText,
    agentName = snapshot.agent?.displayName,
    model = ModelView.of(snapshot.agent, chosenModel),
    canReplyToPade = routing.canReplyToPade,
    replyTarget = routing.effective,
    isMicEnabled = isMicEnabled,
    voice = voice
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
