package dev.avi.walkthrough.tts

import dev.avi.walkthrough.model.VoiceName
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class VoiceLanguageTest {
  private val voices =
    listOf(
      Triple("en-US-AriaNeural", "en-US", "Female"),
      Triple("en-GB-RyanNeural", "en-GB", "Male"),
      Triple("he-IL-AvriNeural", "he-IL", "Male"),
      Triple("he-IL-HilaNeural", "he-IL", "Female"),
      Triple("ar-EG-ShakirNeural", "ar-EG", "Male"),
      Triple("ar-SA-ZariyahNeural", "ar-SA", "Female"),
      Triple("fr-BE-CharlineNeural", "fr-BE", "Female"),
      Triple("fr-FR-DeniseNeural", "fr-FR", "Female")
    ).map { (name, locale, gender) -> Voice(shortName = VoiceName(name), locale = locale, gender = gender) }

  private val aria = VoiceName("en-US-AriaNeural")

  private fun pick(
    locale: String,
    preferred: VoiceName = aria
  ) = VoiceLanguage.pick(voices = voices, locale = locale, preferredVoice = preferred).value

  @Test
  fun `names the language of a non-Latin script`() {
    assertEquals(ScriptLanguage.HEBREW, VoiceLanguage.detect("שלום, מה שלומך?"))
    assertEquals(ScriptLanguage.JAPANESE, VoiceLanguage.detect("こんにちは世界"))
  }

  @Test
  fun `goes with the script most letters are in`() {
    assertEquals(ScriptLanguage.HEBREW, VoiceLanguage.detect("הקוד רץ ב-Node עם WebSocket ומחזיר שמע"))
    assertNull(VoiceLanguage.detect("The word שלום means peace"))
  }

  @Test
  fun `leaves Latin text and empty text undecided`() {
    assertNull(VoiceLanguage.detect("Bonjour tout le monde"))
    assertNull(VoiceLanguage.detect(""))
  }

  @Test
  fun `keeps the preferred voice when it speaks the language`() {
    assertEquals("en-US-AriaNeural", pick("en"))
  }

  @Test
  fun `switches to a voice of the same gender in the other language`() {
    assertEquals("he-IL-HilaNeural", pick("he"))
    assertEquals("he-IL-AvriNeural", pick(locale = "he", preferred = VoiceName("en-GB-RyanNeural")))
  }

  @Test
  fun `honours an exact locale over gender`() {
    assertEquals("ar-EG-ShakirNeural", pick("ar-EG"))
  }

  @Test
  fun `reads a bare language as its main region`() {
    assertEquals("fr-FR-DeniseNeural", pick("fr"))
    assertEquals("en-US-AriaNeural", pick("not a locale"))
  }

  @Test
  fun `falls back to the preferred voice when no voice speaks the language`() {
    assertEquals("en-US-AriaNeural", pick("fi"))
  }

  @Test
  fun `picks a voice for text in another script`() {
    assertEquals("he-IL-HilaNeural", VoiceLanguage.voiceFor(text = "שלום עולם", requested = aria) { voices }.value)
    assertEquals("en-US-AriaNeural", VoiceLanguage.voiceFor(text = "שלום עולם", requested = aria) { null }.value)
  }

  @Test
  fun `never asks for the voice list for Latin text`() {
    val voice = VoiceLanguage.voiceFor(text = "Hello", requested = aria) { error("voice list fetched") }
    assertEquals("en-US-AriaNeural", voice.value)
  }
}
