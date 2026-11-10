package dev.avi.walkthrough.tts

import dev.avi.walkthrough.model.RatePercent
import dev.avi.walkthrough.model.VoiceName

/** When a spoken word starts, in milliseconds from the clip's start, and where it sits in the narrated text. */
internal data class WordBoundary(
  val offsetMilliseconds: Long,
  val durationMilliseconds: Long,
  val text: String,
  val textOffset: Int
)

/** A synthesized narration: the audio and its word timings, for subtitles. */
internal data class NarrationClip(
  val mimeType: AudioMimeType,
  val audio: ByteArray,
  val words: List<WordBoundary>
) {
  override fun equals(other: Any?) =
    other is NarrationClip && other.mimeType == mimeType && other.audio.contentEquals(audio)

  override fun hashCode() = audio.contentHashCode()
}

internal data class NarrationRequest(
  val text: String,
  val voice: VoiceName,
  val rate: RatePercent
)

/** Text to speech. Blocking; call it off the UI thread. */
internal interface NarrationEngine {
  fun synthesize(request: NarrationRequest): NarrationClip

  fun voices(): List<VoiceName>
}

internal enum class AudioMimeType(
  val value: String
) {
  MP3("audio/mpeg")
}
