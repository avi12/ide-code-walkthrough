package dev.avi.walkthrough.tts

import dev.avi.walkthrough.model.VoiceName
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

internal class VoiceCatalogTest {
  private fun voice(
    name: String,
    locale: String,
    gender: String = "Female"
  ) = Voice(VoiceName(name), locale, gender)

  private val catalog =
    VoiceCatalog(
      listOf(
        voice("en-US-AriaNeural", "en-US"),
        voice("en-US-AndrewMultilingualNeural", "en-US", "Male"),
        voice("en-GB-SoniaNeural", "en-GB"),
        voice("he-IL-HilaNeural", "he-IL")
      )
    )

  @Test
  fun `voices read as a name and a gender, not as the service's short name`() {
    assertEquals("Aria \u00b7 Female", VoiceLabels.voice(voice("en-US-AriaNeural", "en-US")))
    assertEquals("Andrew Multilingual", VoiceLabels.personName(VoiceName("en-US-AndrewMultilingualNeural")))
    assertEquals("Xiaobei", VoiceLabels.personName(VoiceName("zh-CN-liaoning-XiaobeiNeural")))
  }

  @Test
  fun `languages are named for a person and sorted, and each lists only its own voices`() {
    assertEquals(
      listOf("English (United Kingdom)", "English (United States)", "Hebrew (Israel)"),
      catalog.languages.map { it.label }
    )
    assertEquals(
      listOf("Andrew Multilingual \u00b7 Male", "Aria \u00b7 Female"),
      catalog.voicesIn("en-US").map {
        it.label
      }
    )
    assertEquals("en-GB", catalog.localeOf(VoiceName("en-GB-SoniaNeural")))
    assertEquals(null, catalog.localeOf(VoiceName("xx-XX-NobodyNeural")))
  }
}
