package dev.avi.walkthrough.tts

import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import dev.avi.walkthrough.model.VoiceName
import java.lang.Character.UnicodeScript

/** One entry of the service's voice list, under the field names it documents. */
internal data class Voice(
  val shortName: VoiceName,
  val locale: String,
  val gender: String
)

/**
 * The Unicode scripts that name their language outright, each with that language's ISO 639-1 code (what a voice's
 * Locale starts with) and its most likely region (CLDR likely subtags). Latin is shared by too many languages to
 * guess from.
 */
internal enum class ScriptLanguage(
  val code: String,
  val likelyRegion: String,
  val scripts: Set<UnicodeScript>
) {
  JAPANESE("ja", "JP", setOf(UnicodeScript.HIRAGANA, UnicodeScript.KATAKANA)),
  HEBREW("he", "IL", setOf(UnicodeScript.HEBREW)),
  ARABIC("ar", "EG", setOf(UnicodeScript.ARABIC)),
  RUSSIAN("ru", "RU", setOf(UnicodeScript.CYRILLIC)),
  GREEK("el", "GR", setOf(UnicodeScript.GREEK)),
  KOREAN("ko", "KR", setOf(UnicodeScript.HANGUL)),
  CHINESE("zh", "CN", setOf(UnicodeScript.HAN)),
  THAI("th", "TH", setOf(UnicodeScript.THAI)),
  HINDI("hi", "IN", setOf(UnicodeScript.DEVANAGARI)),
  ARMENIAN("hy", "AM", setOf(UnicodeScript.ARMENIAN)),
  GEORGIAN("ka", "GE", setOf(UnicodeScript.GEORGIAN))
}

internal sealed interface VoiceListResult {
  data class Voices(
    val voices: List<Voice>
  ) : VoiceListResult

  data class Failed(
    val reason: String
  ) : VoiceListResult
}

internal object VoiceLanguage {
  private const val LOCALE_SEPARATOR = "-"

  /** BCP 47 written loosely: a 2-3 letter language, then 2-8 character subtags; only to tell a tag from free text. */
  private val LANGUAGE_TAG = Regex("^[a-z]{2,3}(?:-[a-z\\d]{2,8})*$", RegexOption.IGNORE_CASE)

  /** Likely regions for bare Latin-script languages, beyond the ones [ScriptLanguage] carries. */
  private val LATIN_LIKELY_REGIONS =
    mapOf(
      "en" to "US",
      "fr" to "FR",
      "de" to "DE",
      "es" to "ES",
      "it" to "IT",
      "pt" to "BR",
      "nl" to "NL",
      "pl" to "PL",
      "tr" to "TR",
      "sv" to "SE",
      "fi" to "FI"
    )

  /** The language whose script most letters are written in, or null when Latin (or nothing) wins. */
  fun detect(text: String): ScriptLanguage? {
    val counts =
      text
        .codePoints()
        .toArray()
        .asIterable()
        .groupingBy { UnicodeScript.of(it) }
        .eachCount()
    val latinLetters = counts[UnicodeScript.LATIN] ?: 0
    val best =
      ScriptLanguage.entries
        .map { language -> language to language.scripts.sumOf { counts[it] ?: 0 } }
        .maxByOrNull { (_, letters) -> letters }
        ?: return null
    val (language, letters) = best
    val isMostLetters = letters > latinLetters
    return language.takeIf { isMostLetters }
  }

  private fun languageOf(locale: String) = locale.substringBefore(LOCALE_SEPARATOR).lowercase()

  /** A bare language means its main region, e.g. `fr` is `fr-FR` and `he` is `he-IL`. */
  private fun likelyLocale(locale: String): String {
    val isBareLanguage = LANGUAGE_TAG.matches(locale) && !locale.contains(LOCALE_SEPARATOR)
    if (!isBareLanguage) {
      return locale
    }
    val language = locale.lowercase()
    val region =
      ScriptLanguage.entries.firstOrNull { it.code == language }?.likelyRegion
        ?: LATIN_LIKELY_REGIONS[language]
        ?: return language
    return "$language$LOCALE_SEPARATOR$region"
  }

  /**
   * Keeps the preferred voice when it already speaks the language, otherwise the closest voice that does: the exact
   * locale first, then the preferred voice's gender.
   */
  fun pick(
    voices: List<Voice>,
    locale: String,
    preferredVoice: VoiceName
  ): VoiceName {
    val language = languageOf(locale)
    val exactLocale = likelyLocale(locale).lowercase()
    val preferred = voices.firstOrNull { it.shortName == preferredVoice }
    val isPreferredFluent = preferred != null && languageOf(preferred.locale) == language
    if (isPreferredFluent) {
      return preferredVoice
    }
    val fluentVoices = voices.filter { languageOf(it.locale) == language }
    val isExactLocale = { voice: Voice -> voice.locale.lowercase() == exactLocale }
    val isSameGender = { voice: Voice -> voice.gender == preferred?.gender }
    val bestVoice =
      fluentVoices.firstOrNull { isExactLocale(it) && isSameGender(it) }
        ?: fluentVoices.firstOrNull(isExactLocale)
        ?: fluentVoices.firstOrNull(isSameGender)
        ?: fluentVoices.firstOrNull()
    return bestVoice?.shortName ?: preferredVoice
  }

  /**
   * The voice for [text]: the requested one, unless the text is in a non-Latin script that voice does not speak.
   * [voices] is asked only then, so Latin text never waits on the voice list; null keeps the requested voice.
   */
  fun voiceFor(
    text: String,
    requested: VoiceName,
    voices: () -> List<Voice>?
  ): VoiceName {
    val language = detect(text) ?: return requested
    val available = voices() ?: return requested
    return pick(voices = available, locale = language.code, preferredVoice = requested)
  }

  fun parseVoiceList(body: String): VoiceListResult =
    try {
      VoiceListResult.Voices(
        JsonParser
          .parseString(body)
          .asJsonArray
          .mapNotNull { (it as? JsonObject)?.let(::voice) }
      )
    } catch (exception: JsonParseException) {
      VoiceListResult.Failed(exception.message ?: "Unreadable voice list")
    } catch (exception: IllegalStateException) {
      VoiceListResult.Failed(exception.message ?: "The voice list is not an array")
    }

  private fun voice(entry: JsonObject): Voice? {
    val shortName = entry.get("ShortName")?.asString ?: return null
    val locale = entry.get("Locale")?.asString ?: return null
    return Voice(shortName = VoiceName(shortName), locale = locale, gender = entry.get("Gender")?.asString.orEmpty())
  }
}
