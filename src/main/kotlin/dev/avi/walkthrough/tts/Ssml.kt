package dev.avi.walkthrough.tts

import dev.avi.walkthrough.model.RatePercent
import dev.avi.walkthrough.model.VoiceName

/** Mirrors Edge's ssml.js: strip control characters, straighten typographic quotes, escape XML, wrap in SSML. */
internal object Ssml {
  /** The five predefined entities of XML 1.0, which is all the escaping an SSML body needs. */
  private val XML_ESCAPES =
    mapOf(
      '<' to "&lt;",
      '>' to "&gt;",
      '&' to "&amp;",
      '"' to "&quot;",
      '\'' to "&apos;"
    )

  private val XML_UNESCAPES = XML_ESCAPES.entries.associate { (character, entity) -> entity to character.toString() }
  private val XML_ENTITIES = Regex(XML_UNESCAPES.keys.joinToString("|"))

  /** Edge's ssml.js replaces each of these with the ASCII quote it stands for. */
  private val STRAIGHT_QUOTES =
    mapOf(
      '‘' to '\'',
      '’' to '\'',
      '‛' to '\'',
      '‚' to '\'',
      '′' to '\'',
      '“' to '"',
      '”' to '"',
      '„' to '"',
      '‟' to '"',
      '″' to '"'
    )

  /** Control characters other than tab, newline and carriage return break the service. */
  private val NON_WHITESPACE_CONTROL = Regex("[\\u0000-\\u0008\\u000E-\\u001F]")

  private const val SSML_NAMESPACE = "http://www.w3.org/2001/10/synthesis"
  private const val LOCALE_SEPARATOR = "-"
  private const val VOICE_LOCALE_PARTS = 2

  /** Negative numbers carry their own minus; the relative form wants a plus on the rest. */
  private const val SIGN_PLUS = "+"

  /** Same length in, same length out, so text offsets carry over from the sanitized text to the original. */
  fun sanitize(text: String) =
    NON_WHITESPACE_CONTROL
      .replace(text, " ")
      .map { STRAIGHT_QUOTES[it] ?: it }
      .joinToString("")

  fun escapeXml(text: String) =
    buildString {
      text.forEach { character -> append(XML_ESCAPES[character] ?: character) }
    }

  /** Word boundaries echo the spoken text as it was escaped in the SSML. */
  fun unescapeXml(text: String) = XML_ENTITIES.replace(text) { XML_UNESCAPES[it.value] ?: it.value }

  /** The rate travels as the documented relative percentage; pitch and volume stay neutral. */
  fun build(
    text: String,
    voice: VoiceName,
    rate: RatePercent
  ): String {
    val sign = SIGN_PLUS.takeUnless { rate.value < 0 }.orEmpty()
    return "<speak version='1.0' xmlns='$SSML_NAMESPACE' xml:lang='${voiceLocale(voice)}'>" +
      "<voice name='${escapeXml(voice.value)}'>" +
      "<prosody pitch='+0Hz' rate='$sign${rate.value}%' volume='+0%'>" +
      escapeXml(sanitize(text)) +
      "</prosody></voice></speak>"
  }

  /** A voice's short name starts with its locale, e.g. `en-US-AriaNeural`. */
  fun voiceLocale(voice: VoiceName) =
    voice.value
      .split(LOCALE_SEPARATOR)
      .take(VOICE_LOCALE_PARTS)
      .joinToString(LOCALE_SEPARATOR)
}
