package dev.avi.walkthrough.tts

import dev.avi.walkthrough.model.RatePercent
import dev.avi.walkthrough.model.VoiceName
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.time.Instant

class EdgeTtsTest {
  @Test
  fun `secMsGec hashes Windows file time rounded down to 5 minutes`() {
    val now = Instant.parse("2026-10-04T12:03:59Z")
    val roundedSeconds = Instant.parse("2026-10-04T12:00:00Z").epochSecond + 11_644_473_600L
    val expected =
      MessageDigest
        .getInstance("SHA-256")
        .digest("${roundedSeconds * 10_000_000L}${EdgeTtsConstants.TRUSTED_CLIENT_TOKEN}".toByteArray())
        .joinToString("") { "%02X".format(it) }
    assertEquals(expected, SecMsGec.at(now).value)
    assertEquals(expected, SecMsGec.at(now.plusSeconds(60)).value)
    assertNotEquals(expected, SecMsGec.at(now.plusSeconds(61)).value)
  }

  @Test
  fun `ssml escapes XML and straightens quotes`() {
    val ssml = Ssml.build(text = "Tom & “Jerry” <3", voice = VoiceName.DEFAULT, rate = RatePercent.NORMAL)
    assertTrue("Tom &amp; &quot;Jerry&quot; &lt;3" in ssml, ssml)
    assertTrue("xml:lang='en-US'" in ssml, ssml)
    assertTrue("rate='+0%'" in ssml, ssml)
  }

  @Test
  fun `ssml writes the rate as a signed percentage`() {
    val slower = Ssml.build(text = "x", voice = VoiceName("de-DE-KatjaNeural"), rate = RatePercent(-30))
    val faster = Ssml.build(text = "x", voice = VoiceName("de-DE-KatjaNeural"), rate = RatePercent(20))
    assertTrue("rate='-30%'" in slower, slower)
    assertTrue("rate='+20%'" in faster, faster)
  }

  @Test
  fun `sanitize keeps the length and drops control characters`() {
    val text = "a\u0001b’c\td"
    val sanitized = Ssml.sanitize(text)
    assertEquals("a b'c\td", sanitized)
    assertEquals(text.length, sanitized.length)
  }

  @Test
  fun `parses text frames`() {
    val frame = Frames.parseText("X-RequestId:abc\r\nPath:turn.end\r\n\r\n{}")
    assertEquals(FramePath.TURN_END, frame.path)
    assertEquals("{}", frame.body)
    assertEquals("abc", frame.headers["X-RequestId"])
  }

  @Test
  fun `builds the frames Edge sends`() {
    val config = Frames.parseText(Frames.configMessage())
    assertEquals(FramePath.SPEECH_CONFIG, config.path)
    assertTrue(EdgeTtsConstants.MP3_OUTPUT_FORMAT in config.body)
    assertTrue("\"wordBoundaryEnabled\":\"true\"" in config.body)
    val ssml = Frames.parseText(Frames.ssmlMessage(requestId = "id", ssml = "<speak/>"))
    assertEquals(FramePath.SSML, ssml.path)
    assertEquals("<speak/>", ssml.body)
    assertEquals(32, Frames.createId().length)
  }

  @Test
  fun `parses binary frames`() {
    val header = "Path:audio\r\n".toByteArray()
    val audio = byteArrayOf(7, 8, 9)
    val bytes =
      ByteBuffer
        .allocate(2 + header.size + audio.size)
        .putShort(header.size.toShort())
        .put(header)
        .put(audio)
        .array()
    val frame = Frames.parseBinary(bytes)
    assertEquals(FramePath.AUDIO, frame?.path)
    assertArrayEquals(audio, frame?.audio)
    assertNull(Frames.parseBinary(byteArrayOf(0, 50, 1)))
  }

  @Test
  fun `extracts word boundaries in ticks`() {
    val body =
      """{"Metadata":[{"Type":"WordBoundary","Data":{"Offset":1000000,"Duration":5000000,""" +
        """"text":{"Text":"Hi &amp; bye"}}},{"Type":"SessionEnd","Data":{}}]}"""
    val result = WordMetadata.parse(body)
    assertEquals(MetadataResult.Words(listOf(SpokenWord(1_000_000, 5_000_000, "Hi & bye"))), result)
  }

  @Test
  fun `reports malformed metadata as a value`() {
    assertTrue(WordMetadata.parse("not json") is MetadataResult.Malformed)
    assertTrue(WordMetadata.parse("[]") is MetadataResult.Malformed)
  }

  @Test
  fun `unescapes words the SSML escaped`() {
    assertEquals("<b> & \"it's\"", Ssml.unescapeXml("&lt;b&gt; &amp; &quot;it&apos;s&quot;"))
  }

  @Test
  fun `keeps short text whole`() {
    assertEquals(listOf(TextChunk("Hello there.", 0)), TextChunks.split("Hello there."))
  }

  @Test
  fun `splits at sentence ends and keeps offsets`() {
    val text = "One two three. Four five six. Seven eight nine."
    val chunks = TextChunks.split(text = text, maxLength = 20)
    assertEquals(text, chunks.joinToString("") { it.text })
    chunks.forEach { chunk ->
      assertTrue(chunk.text.length <= 20)
      assertEquals(chunk.text, text.substring(chunk.start, chunk.start + chunk.text.length))
    }
  }

  @Test
  fun `hard-cuts text without spaces`() {
    assertEquals(listOf(10, 10, 5), TextChunks.split(text = "a".repeat(25), maxLength = 10).map { it.text.length })
  }

  @Test
  fun `locates each word after the previous one`() {
    val locator = WordLocator("the cat and the dog")
    assertEquals(0, locator.locate("the"))
    assertEquals(12, locator.locate("the"))
    assertNull(locator.locate("cat"))
  }

  @Test
  fun `assembles chunks onto one timeline and into the original text`() {
    val text = "Say “hi”. Then go."
    val chunks = TextChunks.split(text = text, maxLength = 12)
    assertEquals(2, chunks.size)
    // 6000 bytes of 48 kbit/s mp3 is one second
    val first =
      SpokenChunk(chunks[0], ByteArray(6000), listOf(SpokenWord(0, 2_000_000, "Say"), SpokenWord(3_000_000, 1, "hi")))
    val second =
      SpokenChunk(chunks[1], ByteArray(10), listOf(SpokenWord(500_000, 1, "Then"), SpokenWord(900_000, 1, "go")))
    val clip = ClipAssembler.assemble(text = text, chunks = listOf(first, second))
    assertEquals(6010, clip.audio.size)
    assertEquals(AudioMimeType.MP3, clip.mimeType)
    assertEquals(
      listOf(
        WordBoundary(offsetMilliseconds = 0, durationMilliseconds = 200, text = "Say", textOffset = 0),
        WordBoundary(offsetMilliseconds = 300, durationMilliseconds = 0, text = "hi", textOffset = 5),
        WordBoundary(offsetMilliseconds = 1050, durationMilliseconds = 0, text = "Then", textOffset = 10),
        WordBoundary(offsetMilliseconds = 1090, durationMilliseconds = 0, text = "go", textOffset = 15)
      ),
      clip.words
    )
  }

  @Test
  fun `parses the voice list`() {
    val body = """[{"ShortName":"en-US-AriaNeural","Locale":"en-US","Gender":"Female","FriendlyName":"Aria"},{"x":1}]"""
    assertEquals(
      VoiceListResult.Voices(listOf(Voice(VoiceName("en-US-AriaNeural"), "en-US", "Female"))),
      VoiceLanguage.parseVoiceList(body)
    )
    assertTrue(VoiceLanguage.parseVoiceList("{}") is VoiceListResult.Failed)
  }
}
