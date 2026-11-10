package dev.avi.walkthrough.tts

import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import java.nio.ByteBuffer
import java.time.ZoneOffset
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID

/** The paths audioStreamer.js sends (speech.config, ssml) and the ones it reads in what comes back. */
internal enum class FramePath(
  val value: String
) {
  SPEECH_CONFIG("speech.config"),
  SSML("ssml"),
  AUDIO_METADATA("audio.metadata"),
  TURN_END("turn.end"),
  AUDIO("audio");

  companion object {
    fun of(value: String?) = entries.firstOrNull { it.value == value }
  }
}

/** A word as the service reports it: offsets in 100 ns ticks from the start of its own request's audio. */
internal data class SpokenWord(
  val offsetTicks: Long,
  val durationTicks: Long,
  val text: String
)

internal data class TextFrame(
  val path: FramePath?,
  val headers: Map<String, String>,
  val body: String
)

internal class BinaryFrame(
  val path: FramePath?,
  val audio: ByteArray
)

/**
 * The frame grammar of the Read Aloud socket, recovered from Edge's audioStreamer.js.
 * Text frames are `Header:value\r\n...\r\n\r\n<body>`; binary frames a u16 big-endian header length, the header
 * text, then audio bytes.
 */
internal object Frames {
  private const val HEADER_REQUEST_ID = "X-RequestId"
  private const val HEADER_TIMESTAMP = "X-Timestamp"
  private const val HEADER_CONTENT_TYPE = "Content-Type"
  private const val HEADER_PATH = "Path"
  private const val LINE_BREAK = "\r\n"
  private const val HEADER_SEPARATOR = ':'
  private const val HEADER_BODY_SEPARATOR = "$LINE_BREAK$LINE_BREAK"
  private const val BINARY_HEADER_LENGTH_BYTES = 2
  private const val UNSIGNED_SHORT_MASK = 0xFFFF
  private const val JSON_CONTENT_TYPE = "application/json; charset=utf-8"
  private const val SSML_CONTENT_TYPE = "application/ssml+xml"

  /** Edge sends `Date.toString()` with a stray "Z" appended, which the server accepts. */
  private val TIMESTAMP_FORMAT =
    DateTimeFormatter.ofPattern("EEE MMM dd yyyy HH:mm:ss 'GMT+0000 (Coordinated Universal Time)Z'", Locale.US)

  /** Edge's ids are 32 random hex characters, a UUID without dashes. */
  fun createId() = UUID.randomUUID().toString().replace("-", "")

  private fun timestamp() = TIMESTAMP_FORMAT.format(ZonedDateTime.now(ZoneOffset.UTC))

  private fun textFrame(
    headers: List<Pair<String, String>>,
    body: String
  ) = headers.joinToString("") { (name, value) -> "$name$HEADER_SEPARATOR$value$LINE_BREAK" } + LINE_BREAK + body

  /** The speech.config body Edge's config.js sends, booleans quoted as strings and all. */
  fun configMessage(outputFormat: String = EdgeTtsConstants.MP3_OUTPUT_FORMAT): String {
    val metadataOptions =
      JsonObject().apply {
        addProperty("sentenceBoundaryEnabled", "false")
        addProperty("wordBoundaryEnabled", "true")
      }
    val audio =
      JsonObject().apply {
        add("metadataoptions", metadataOptions)
        addProperty("outputFormat", outputFormat)
      }
    val synthesis = JsonObject().apply { add("audio", audio) }
    val context = JsonObject().apply { add("synthesis", synthesis) }
    val config = JsonObject().apply { add("context", context) }
    return textFrame(
      headers =
        listOf(
          HEADER_TIMESTAMP to timestamp(),
          HEADER_CONTENT_TYPE to JSON_CONTENT_TYPE,
          HEADER_PATH to FramePath.SPEECH_CONFIG.value
        ),
      body = config.toString()
    )
  }

  fun ssmlMessage(
    requestId: String,
    ssml: String
  ) = textFrame(
    headers =
      listOf(
        HEADER_REQUEST_ID to requestId,
        HEADER_CONTENT_TYPE to SSML_CONTENT_TYPE,
        HEADER_TIMESTAMP to timestamp(),
        HEADER_PATH to FramePath.SSML.value
      ),
    body = ssml
  )

  private fun parseHeaders(block: String) =
    block
      .split(LINE_BREAK)
      .mapNotNull { line ->
        val separator = line.indexOf(HEADER_SEPARATOR)
        val isHeaderLine = separator > 0
        if (isHeaderLine) {
          line.substring(0, separator) to line.substring(separator + 1).trim()
        } else {
          null
        }
      }.toMap()

  fun parseText(data: String): TextFrame {
    val separator = data.indexOf(HEADER_BODY_SEPARATOR)
    val hasBody = separator >= 0
    if (!hasBody) {
      val headers = parseHeaders(data)
      return TextFrame(path = FramePath.of(headers[HEADER_PATH]), headers = headers, body = "")
    }
    val headers = parseHeaders(data.substring(0, separator))
    return TextFrame(
      path = FramePath.of(headers[HEADER_PATH]),
      headers = headers,
      body = data.substring(separator + HEADER_BODY_SEPARATOR.length)
    )
  }

  /** Null when the frame is too short to hold the header length it claims. */
  fun parseBinary(data: ByteArray): BinaryFrame? {
    val isTooShortForLength = data.size < BINARY_HEADER_LENGTH_BYTES
    if (isTooShortForLength) {
      return null
    }
    val headerLength = ByteBuffer.wrap(data).short.toInt() and UNSIGNED_SHORT_MASK
    val audioStart = BINARY_HEADER_LENGTH_BYTES + headerLength
    val isTooShortForHeader = data.size < audioStart
    if (isTooShortForHeader) {
      return null
    }
    val header = String(data, BINARY_HEADER_LENGTH_BYTES, headerLength, Charsets.UTF_8)
    return BinaryFrame(
      path = FramePath.of(parseHeaders(header)[HEADER_PATH]),
      audio = data.copyOfRange(audioStart, data.size)
    )
  }
}

/** The audio.metadata body: Edge's wordBoundary.js keeps the WordBoundary entries and drops every other type. */
internal object WordMetadata {
  private const val WORD_BOUNDARY_TYPE = "WordBoundary"

  /** The WordBoundary entries of an audio.metadata body; every other metadata type is dropped. */
  fun parse(body: String): MetadataResult =
    try {
      readWords(body)
    } catch (exception: JsonParseException) {
      MetadataResult.Malformed(exception.message ?: "Unreadable audio metadata")
    } catch (exception: IllegalStateException) {
      MetadataResult.Malformed(exception.message ?: "Unexpected audio metadata shape")
    } catch (exception: ClassCastException) {
      MetadataResult.Malformed(exception.message ?: "Unexpected audio metadata shape")
    } catch (exception: NumberFormatException) {
      MetadataResult.Malformed(exception.message ?: "Unreadable word offset")
    }

  private fun readWords(body: String): MetadataResult {
    val metadata =
      JsonParser.parseString(body).asJsonObject.getAsJsonArray("Metadata")
        ?: return MetadataResult.Malformed("Audio metadata without a Metadata array")
    val words =
      metadata
        .mapNotNull { it as? JsonObject }
        .filter { it.get("Type")?.asString == WORD_BOUNDARY_TYPE }
        .mapNotNull { entry -> entry.getAsJsonObject("Data")?.let(::spokenWord) }
    return MetadataResult.Words(words)
  }

  private fun spokenWord(data: JsonObject): SpokenWord? {
    val offset = data.get("Offset")?.asLong ?: return null
    val duration = data.get("Duration")?.asLong ?: return null
    val text = data.getAsJsonObject("text")?.get("Text")?.asString ?: return null
    return SpokenWord(offsetTicks = offset, durationTicks = duration, text = Ssml.unescapeXml(text))
  }
}

internal sealed interface MetadataResult {
  data class Words(
    val words: List<SpokenWord>
  ) : MetadataResult

  data class Malformed(
    val reason: String
  ) : MetadataResult
}
