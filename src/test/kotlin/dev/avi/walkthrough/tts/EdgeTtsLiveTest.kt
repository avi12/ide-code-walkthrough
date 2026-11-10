package dev.avi.walkthrough.tts

import dev.avi.walkthrough.model.RatePercent
import dev.avi.walkthrough.model.VoiceName
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable

/** Hits the real Read Aloud service: `LIVE=1 ./gradlew test --tests 'dev.avi.walkthrough.tts.*'`. */
@EnabledIfEnvironmentVariable(named = "LIVE", matches = "1")
class EdgeTtsLiveTest {
  private val engine = EdgeTtsEngine()

  @Test
  fun `lists voices`() {
    assertTrue(VoiceName.DEFAULT in engine.voices())
  }

  @Test
  fun `streams mp3 and word boundaries anonymously`() {
    val outcome =
      engine.speak(
        NarrationRequest(text = "Hello from IntelliJ.", voice = VoiceName.DEFAULT, rate = RatePercent.NORMAL)
      )
    check(outcome is SynthesisOutcome.Spoken) { "Expected audio, got $outcome" }
    val clip = outcome.clip
    assertEquals(CredentialKind.ANONYMOUS, outcome.credential)
    assertTrue(clip.audio.size > MIN_AUDIO_BYTES, "Only ${clip.audio.size} bytes")
    val isMp3 = clip.audio.startsWith(ID3_TAG) || clip.audio[0] == FRAME_SYNC
    assertTrue(isMp3, "Not an mp3 stream")
    assertEquals(listOf("Hello", "from", "IntelliJ"), clip.words.map { it.text })
    assertEquals(listOf(0, 6, 11), clip.words.map { it.textOffset })
    assertTrue(
      clip.words.zipWithNext().all { (earlier, later) ->
        later.offsetMilliseconds > earlier.offsetMilliseconds
      }
    )
  }

  @Test
  fun `switches to a Hebrew voice for Hebrew text`() {
    val outcome = engine.speak(NarrationRequest(text = "שלום עולם", voice = VoiceName.DEFAULT, rate = RatePercent(20)))
    check(outcome is SynthesisOutcome.Spoken) { "Expected audio, got $outcome" }
    assertTrue(outcome.voice.value.startsWith("he-IL"), outcome.voice.value)
    assertTrue(outcome.clip.words.isNotEmpty())
  }

  private fun ByteArray.startsWith(prefix: ByteArray) =
    size >= prefix.size && prefix.indices.all { this[it] == prefix[it] }

  private companion object {
    const val MIN_AUDIO_BYTES = 5000
    val ID3_TAG = "ID3".toByteArray()
    const val FRAME_SYNC = 0xFF.toByte()
  }
}
