package dev.avi.walkthrough.voice

import com.google.gson.JsonObject

/** What the user asked for by voice, once Gemini turned it into a function call. */
internal sealed interface VoiceCommand {
  /** Ask the coding agent; it explores the project and answers with a walkthrough. */
  data class WalkThrough(
    val question: String
  ) : VoiceCommand

  data object NextStep : VoiceCommand

  data object PreviousStep : VoiceCommand

  /** 0-based, as the walkthrough cursor counts. */
  data class GoToStep(
    val stepIndex: Int
  ) : VoiceCommand

  /** A follow-up about the step on screen; to PADE only when the user said so. */
  data class Reply(
    val text: String,
    val isToPade: Boolean
  ) : VoiceCommand

  /** Cancels the agent's run. */
  data object Stop : VoiceCommand

  data object EndVoiceSession : VoiceCommand
}

/** How a function call reads: a command, or why it cannot be one (told back to Gemini). */
internal sealed interface ToolCallReading {
  data class Command(
    val command: VoiceCommand
  ) : ToolCallReading

  data class Invalid(
    val reason: String
  ) : ToolCallReading
}

/** The functions Gemini may call; [id] is the name it calls them by. */
internal enum class VoiceTool(
  val id: String,
  val description: String,
  val parameters: List<FunctionParameter> = emptyList()
) {
  WALK_THROUGH(
    "walk_through",
    "Ask the coding agent, which reads the project's code, how something works. It answers with a step-by-step " +
      "walkthrough shown beside the code, after a minute or two. Use it for any question that needs the code.",
    listOf(
      FunctionParameter(
        name = "question",
        type = ParameterType.STRING,
        description = "The user's question, complete and self-contained, in English",
        isRequired = true
      )
    )
  ),
  NEXT_STEP("next_step", "Show the walkthrough's next step."),
  PREVIOUS_STEP("previous_step", "Show the walkthrough's previous step."),
  GO_TO_STEP(
    "go_to_step",
    "Show one step of the walkthrough by its number.",
    listOf(
      FunctionParameter(
        name = "step_number",
        type = ParameterType.INTEGER,
        description = "The step's number as the user says it, starting at 1",
        isRequired = true
      )
    )
  ),
  REPLY(
    "reply",
    "Send a follow-up about the step on screen to the coding agent, when the context you have cannot answer it. " +
      "Its answer arrives later.",
    listOf(
      FunctionParameter(
        name = "text",
        type = ParameterType.STRING,
        description = "The follow-up, complete and self-contained",
        isRequired = true
      ),
      FunctionParameter(
        name = "to_pade",
        type = ParameterType.BOOLEAN,
        description = "True only when the user asks to send it to PADE",
        isRequired = false
      )
    )
  ),
  STOP("stop", "Stop the coding agent's current run when the user asks to stop or cancel it."),
  END_VOICE_SESSION("end_voice_session", "End this voice conversation when the user says goodbye or asks to.");

  val declaration
    get() = FunctionDeclaration(name = id, description = description, parameters = parameters)

  companion object {
    fun byId(id: String) = entries.firstOrNull { it.id == id }

    val declarations
      get() = entries.map { it.declaration }
  }
}

/** Reads Gemini's function calls into [VoiceCommand]s. Pure. */
internal object VoiceTools {
  fun read(call: FunctionCall): ToolCallReading {
    val tool = VoiceTool.byId(call.name) ?: return ToolCallReading.Invalid("There is no function named ${call.name}")
    val args = call.args
    val command =
      when (tool) {
        VoiceTool.WALK_THROUGH -> args.text("question")?.let { VoiceCommand.WalkThrough(it) }
        VoiceTool.NEXT_STEP -> VoiceCommand.NextStep
        VoiceTool.PREVIOUS_STEP -> VoiceCommand.PreviousStep
        VoiceTool.GO_TO_STEP -> args.positiveWhole("step_number")?.let { VoiceCommand.GoToStep(it - 1) }
        VoiceTool.REPLY -> args.text("text")?.let { VoiceCommand.Reply(text = it, isToPade = args.flag("to_pade")) }
        VoiceTool.STOP -> VoiceCommand.Stop
        VoiceTool.END_VOICE_SESSION -> VoiceCommand.EndVoiceSession
      }
    if (command == null) {
      return ToolCallReading.Invalid(
        "${tool.id} needs ${tool.parameters.filter { it.isRequired }.joinToString { it.name }}"
      )
    }
    return ToolCallReading.Command(command)
  }

  private fun JsonObject.primitive(name: String) = get(name)?.takeIf { it.isJsonPrimitive }?.asJsonPrimitive

  private fun JsonObject.text(name: String) =
    primitive(name)
      ?.takeIf { it.isString }
      ?.asString
      ?.trim()
      ?.takeIf { it.isNotEmpty() }

  /** Gemini may send a whole number as `2` or `2.0`. */
  private fun JsonObject.positiveWhole(name: String): Int? {
    val number = primitive(name)?.takeIf { it.isNumber }?.asDouble ?: return null
    val isPositiveWhole = number >= 1 && number == Math.floor(number) && number <= Int.MAX_VALUE
    return number.toInt().takeIf { isPositiveWhole }
  }

  private fun JsonObject.flag(name: String) = primitive(name)?.takeIf { it.isBoolean }?.asBoolean == true
}
