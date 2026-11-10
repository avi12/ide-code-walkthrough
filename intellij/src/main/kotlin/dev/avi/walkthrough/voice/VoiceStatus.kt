package dev.avi.walkthrough.voice

import com.intellij.util.messages.Topic

/** Where the voice conversation is; the chat's mic button shows it. */
internal enum class VoiceState {
  IDLE,
  CONNECTING,
  LISTENING,
  SPEAKING,
  ERROR;

  val isActive
    get() = this == CONNECTING || this == LISTENING || this == SPEAKING
}

/** The voice conversation as the UI shows it, as one immutable value. */
internal data class VoiceStatus(
  val state: VoiceState,
  val captions: List<Caption>,
  val error: String?
) {
  companion object {
    val IDLE = VoiceStatus(state = VoiceState.IDLE, captions = emptyList(), error = null)
  }
}

internal fun interface VoiceListener {
  fun changed(status: VoiceStatus)

  companion object {
    @Topic.ProjectLevel
    val TOPIC = Topic.create("Code walkthrough voice", VoiceListener::class.java)
  }
}
