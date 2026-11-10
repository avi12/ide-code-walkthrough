package dev.avi.walkthrough.ui

import dev.avi.walkthrough.AgentChoice
import dev.avi.walkthrough.ReplyTarget
import dev.avi.walkthrough.SessionSnapshot
import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.agent.Effort
import dev.avi.walkthrough.agent.ModelCatalog
import dev.avi.walkthrough.model.AreaName
import dev.avi.walkthrough.model.ChatTurn
import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ModelId
import dev.avi.walkthrough.model.ProjectPath
import dev.avi.walkthrough.model.Role
import dev.avi.walkthrough.model.StepCursor
import dev.avi.walkthrough.model.TurnId
import dev.avi.walkthrough.model.Walkthrough
import dev.avi.walkthrough.recents.RecentSummary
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
  val effort: EffortView?,
  val recents: List<RecentView>,
  val canReplyToPade: Boolean,
  val replyTarget: ReplyTarget,
  val isMicEnabled: Boolean,
  val voice: VoiceView
)

/** One entry of the picker: an agent ([agent] is its id, or Auto) with one of its models ("" for its default). */
internal data class ModelOption(
  val agent: String,
  val agentName: String,
  val model: String
)

/** The picker beside the mic: the entry in use, and every agent installed here with the models it suggests. */
internal data class ModelView(
  val current: ModelOption,
  val options: List<ModelOption>
) {
  companion object {
    fun of(
      offered: List<AgentKind>,
      choice: AgentChoice,
      resolved: AgentKind?,
      modelOf: (AgentKind) -> ModelId?
    ): ModelView? {
      if (resolved == null) {
        return null
      }
      val auto = ModelOption(AgentKind.AUTO_ID, "Auto", "")
      val options =
        listOf(auto) +
          offered.flatMap { kind ->
            val models = ModelCatalog.suggestions(kind).map { it.value }
            (listOf("") + models).map { ModelOption(kind.id, kind.displayName, it) }
          }
      val chosen = modelOf(resolved)?.value.orEmpty()
      val current =
        when (choice) {
          AgentChoice.Auto -> auto
          is AgentChoice.Fixed -> ModelOption(resolved.id, resolved.displayName, chosen)
        }
      val hasCurrent = current in options
      val listed =
        if (hasCurrent) {
          options
        } else {
          options + current
        }
      return ModelView(current = current, options = listed)
    }
  }
}

/** What the user can choose in the chat: the model and effort (null when the agent has none), and the recents. */
internal data class ChatChoices(
  val model: ModelView?,
  val effort: EffortView?,
  val recents: List<RecentView>
) {
  companion object {
    val NONE = ChatChoices(model = null, effort = null, recents = emptyList())
  }
}

/** The effort picker: the level in use ("" is the agent's default) and the levels the agent takes. */
internal data class EffortView(
  val current: String,
  val levels: List<EffortLevel>
) {
  companion object {
    /** Null for an agent with no effort setting, and before an agent is known. */
    fun of(
      kind: AgentKind?,
      chosen: Effort?
    ): EffortView? {
      val levels = kind?.let(Effort::supported).orEmpty()
      return if (levels.isEmpty()) {
        null
      } else {
        EffortView(current = chosen?.id.orEmpty(), levels = levels.map { EffortLevel(it.id, it.label) })
      }
    }
  }
}

/** One chat in the recents menu; [updatedAt] is epoch milliseconds, which the page words as "2 hours ago". */
internal data class RecentView(
  val id: String,
  val title: String,
  val updatedAt: Long,
  val agentName: String?
) {
  companion object {
    fun of(recent: RecentSummary) =
      RecentView(
        id = recent.id.value,
        title = recent.title,
        updatedAt = recent.updatedAt,
        agentName = recent.agent?.displayName
      )
  }
}

internal data class EffortLevel(
  val id: String,
  val label: String
)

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
  val location: String,
  val area: AreaView?
)

/** An area as the page shows it: the id of a common one picks its colour ("" for a project's own), the label is the text. */
internal data class AreaView(
  val id: String,
  val label: String
) {
  companion object {
    fun of(area: AreaName?) = area?.let { AreaView(it.known?.id.orEmpty(), it.value) }
  }
}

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
    choices: ChatChoices = ChatChoices.NONE
  ) = ChatView(
    turns = snapshot.turns.map(::turnView),
    cursor = snapshot.cursor,
    stepCount = snapshot.stepCount,
    currentStepTitle = snapshot.currentStep?.title,
    isBusy = snapshot.isBusy,
    progress = snapshot.progress,
    streamingText = snapshot.streamingText,
    agentName = snapshot.agent?.displayName,
    model = choices.model,
    effort = choices.effort,
    recents = choices.recents,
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
            location = StepLocation.format(it.file, it.lines),
            area = AreaView.of(it.area)
          )
        }
    )
}
