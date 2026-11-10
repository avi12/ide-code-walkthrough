package dev.avi.walkthrough.ui

import com.google.gson.Gson

/** The messages the IDE sends to a page; [id] is the `type` the page's handlers listen for. */
internal enum class OutgoingType(
  val id: String
) {
  THEME("theme"),
  STATE("state"),
  STEP("step"),
  FOCUS_PROMPT("focusPrompt"),
  FOCUS_REPLY("focusReply"),
  NARRATION("narration"),
  NARRATION_FAILED("narrationFailed")
}

/** Where a page sits, which decides its ground color: the tool window's panel or the editor. */
internal enum class ThemeSurface { TOOL_WINDOW, EDITOR }

/** The pages served from `web/`. */
internal enum class WebPageKind(
  val file: String,
  val surface: ThemeSurface
) {
  CHAT("chat.html", ThemeSurface.TOOL_WINDOW),
  STEP("step.html", ThemeSurface.EDITOR)
}

internal object PageScript {
  private val gson = Gson()

  /** The JavaScript that hands one message to the page's `WalkthroughHost.receive`. */
  fun receive(
    type: OutgoingType,
    data: Any
  ): String = "WalkthroughHost.receive(${gson.toJson(mapOf("type" to type.id, "data" to data))});"

  /** Connects the page's outgoing messages to the IDE; [post] is the JS that sends the variable `message`. */
  fun connect(post: String) = "WalkthroughHost.connect(function(message) { $post });"
}
