package dev.avi.walkthrough.voice

import com.intellij.openapi.Disposable

/** What carries the voice conversation; picked in the settings. */
internal enum class VoiceEngineKind(
  val id: String,
  val displayName: String
) {
  /** The user's Gemini subscription, through Gemini's own web client in Chrome (see `voice/glic/`). */
  GLIC_SUBSCRIPTION("glicSubscription", "Your Gemini subscription (Chrome extension)"),

  /** The official Gemini Live API with the user's own key, inside the IDE. */
  API_KEY("apiKey", "Your Gemini API key");

  companion object {
    val DEFAULT = GLIC_SUBSCRIPTION

    fun byId(id: String) = entries.firstOrNull { it.id == id } ?: DEFAULT
  }
}

/**
 * One way of holding the voice conversation. The mic button, the action and the captions see only this: each engine
 * keeps its own [VoiceStatus] and publishes every change on [VoiceListener.TOPIC].
 */
internal interface VoiceEngine : Disposable {
  val current: VoiceStatus

  /** Does nothing while a conversation is already active. */
  fun start()

  fun stop()
}
