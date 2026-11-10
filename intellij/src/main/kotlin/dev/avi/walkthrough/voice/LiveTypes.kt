package dev.avi.walkthrough.voice

import dev.avi.walkthrough.model.VoiceName
import java.net.URI
import java.net.URLEncoder

/** A Gemini API key. Its [toString] never shows the key, so it cannot leak into a log or a message. */
@JvmInline
internal value class GeminiApiKey(
  val value: String
) {
  init {
    require(value.isNotBlank()) { "A Gemini API key cannot be blank" }
  }

  override fun toString() = "GeminiApiKey(hidden)"
}

/** A Live API model name without the `models/` prefix, such as `gemini-3.8-live`. */
@JvmInline
internal value class LiveModel(
  val value: String
) {
  init {
    require(value.isNotBlank()) { "A Live model name cannot be blank" }
  }

  companion object {
    val DEFAULT = LiveModel("gemini-3.8-live")
  }
}

/** One of Gemini Live's prebuilt voices, such as `Kore` or `Puck`. */
@JvmInline
internal value class LiveVoice(
  val value: String
) {
  init {
    require(value.isNotBlank()) { "A Live voice name cannot be blank" }
  }

  companion object {
    val DEFAULT = LiveVoice("Kore")
  }
}

/** The id Gemini gives a function call; its response must carry the same one. */
@JvmInline
internal value class ToolCallId(
  val value: String
)

/** What the server hands out to resume the same conversation on a new connection. */
@JvmInline
internal value class ResumeHandle(
  val value: String
)

/**
 * The language Gemini speaks, as the reference voice tutor offers it. [nudgeVoice] reads the subscription engine's
 * spoken nudges (see `voice/glic/GlicBrief`), in a voice that is not Gemini's.
 */
internal enum class LiveLanguage(
  val id: String,
  val displayName: String,
  val rule: String,
  val nudgeVoice: VoiceName
) {
  ENGLISH("en", "English", "Speak English.", VoiceName("en-US-AndrewNeural")),
  HEBREW(
    "he",
    "Hebrew (עברית)",
    "Speak natural spoken Hebrew. Keep code, identifiers and technical terms in English. " +
      "If the user switches to English, follow them.",
    VoiceName("he-IL-AvriNeural")
  );

  companion object {
    fun byId(id: String) = entries.firstOrNull { it.id == id } ?: ENGLISH
  }
}

/** The fixed facts of the Live API, from the reference client's `defaults.ts`. */
internal object LiveDefaults {
  const val ENDPOINT =
    "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent"
  const val MIC_SAMPLE_RATE = 16_000
  const val SPEAKER_SAMPLE_RATE = 24_000
  const val MIC_MIME_TYPE = "audio/pcm;rate=$MIC_SAMPLE_RATE"

  /** The key rides the query string, as the Live API documents for WebSockets. Never log this URI. */
  fun socketUri(key: GeminiApiKey): URI = URI.create("$ENDPOINT?key=${URLEncoder.encode(key.value, Charsets.UTF_8)}")
}
