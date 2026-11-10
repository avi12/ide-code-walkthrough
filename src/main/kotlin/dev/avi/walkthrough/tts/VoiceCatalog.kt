package dev.avi.walkthrough.tts

import dev.avi.walkthrough.model.VoiceName
import java.util.Locale

/** A language the voices come in: its locale tag (`en-US`) and how a person reads it ("English (United States)"). */
internal data class LanguageItem(
  val locale: String,
  val label: String
)

/** One voice in a language: "Aria · Female" instead of `en-US-AriaNeural`. */
internal data class VoiceItem(
  val name: VoiceName,
  val label: String
)

/** The service's voices, arranged to be picked by language and then by name. */
internal class VoiceCatalog(
  private val voices: List<Voice>
) {
  val languages: List<LanguageItem> =
    voices
      .map { it.locale }
      .distinct()
      .map { LanguageItem(it, VoiceLabels.language(it)) }
      .sortedBy { it.label }

  fun voicesIn(locale: String): List<VoiceItem> =
    voices
      .filter { it.locale == locale }
      .map { VoiceItem(it.shortName, VoiceLabels.voice(it)) }
      .sortedBy { it.label }

  /** The language [name] belongs to; null for a voice the service did not list. */
  fun localeOf(name: VoiceName) = voices.firstOrNull { it.shortName == name }?.locale
}

internal object VoiceLabels {
  private val CAMEL_BOUNDARY = Regex("(?<=[a-z])(?=[A-Z])")

  /** "English (United States)" for `en-US`. */
  fun language(locale: String): String {
    val name = Locale.forLanguageTag(locale).getDisplayName(Locale.ENGLISH)
    return name.ifBlank { locale }
  }

  /** The voice's own name and its gender: "Andrew Multilingual · Male" for `en-US-AndrewMultilingualNeural`. */
  fun voice(voice: Voice): String = "${personName(voice.shortName)} \u00b7 ${voice.gender}"

  /** The name part of a short name, without the locale in front and `Neural` behind, words split. */
  fun personName(name: VoiceName): String =
    name.value
      .substringAfterLast('-')
      .removeSuffix("Neural")
      .replace(CAMEL_BOUNDARY, " ")
}
