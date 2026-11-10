package dev.avi.walkthrough.voice

import com.intellij.openapi.project.Project
import dev.avi.walkthrough.ReplyTarget
import dev.avi.walkthrough.WalkthroughSession
import dev.avi.walkthrough.model.StepCursor
import dev.avi.walkthrough.ui.ReplyTargetState

/**
 * Runs what the user asked for by voice on the walkthrough and words what came of each (for the API-key engine's tool
 * response; the subscription engine reads the commands from Gemini's captions). Runs on the EDT,
 * where the walkthrough's own UI calls it too. A step move it reports goes to [onStepReported].
 */
internal class VoiceCommandRunner(
  private val project: Project,
  private val onStepReported: (StepCursor?) -> Unit,
  private val onEndRequested: () -> Unit
) {
  private val walkthrough
    get() = WalkthroughSession.get(project)

  fun respond(calls: List<FunctionCall>): ClientMessage {
    val responses =
      calls.map { call ->
        val result =
          when (val reading = VoiceTools.read(call)) {
            is ToolCallReading.Invalid -> reading.reason
            is ToolCallReading.Command -> run(reading.command)
          }
        FunctionResponse(id = call.id, name = call.name, result = result)
      }
    return LiveMessages.toolResponse(responses)
  }

  fun run(command: VoiceCommand): String =
    when (command) {
      is VoiceCommand.WalkThrough -> {
        walkthrough.ask(command.question)
        VoiceBrief.WALK_THROUGH_STARTED
      }

      VoiceCommand.NextStep -> {
        move { walkthrough.next() }
      }

      VoiceCommand.PreviousStep -> {
        move { walkthrough.previous() }
      }

      is VoiceCommand.GoToStep -> {
        move { walkthrough.current.cursor?.let { walkthrough.goTo(it.copy(stepIndex = command.stepIndex)) } }
      }

      is VoiceCommand.Reply -> {
        reply(command)
      }

      VoiceCommand.Stop -> {
        walkthrough.cancel()
        VoiceBrief.STOPPED
      }

      VoiceCommand.EndVoiceSession -> {
        onEndRequested()
        VoiceBrief.ENDING
      }
    }

  /** Moves the cursor and reports the step now on screen, which then needs no briefing of its own. */
  private fun move(change: () -> Unit): String {
    val before = walkthrough.current
    change()
    val after = walkthrough.current
    onStepReported(after.cursor)
    return VoiceBrief.stepMoved(before = before, after = after)
  }

  private fun reply(command: VoiceCommand.Reply): String {
    val snapshot = walkthrough.current
    val canReplyToPade = ReplyTargetState.get(project).routing(snapshot).canReplyToPade
    val isToPade = command.isToPade && canReplyToPade
    val target =
      if (isToPade) {
        ReplyTarget.PADE
      } else {
        ReplyTarget.CHAT
      }
    walkthrough.reply(text = command.text, target = target, step = snapshot.currentStep)
    return VoiceBrief.replySent(isToPade = isToPade, wasPadeRequested = command.isToPade)
  }
}
