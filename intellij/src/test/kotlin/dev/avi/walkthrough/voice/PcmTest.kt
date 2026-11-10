package dev.avi.walkthrough.voice

import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

/** Mirrors the reference client's `pcm.test.ts`, plus the JVM-only capture conversion and the echo gate. */
internal class PcmTest {
  @Test
  fun `maps the full float range onto 16-bit samples and clamps the rest`() {
    val pcm = Pcm.floatToPcm16(floatArrayOf(0f, 1f, -1f, 2f, -2f))
    assertEquals(listOf<Short>(0, 32767, -32768, 32767, -32768), pcm.toList())
  }

  @Test
  fun `reads little-endian samples back into floats`() {
    val bytes = Pcm.pcm16Bytes(shortArrayOf(0, 32767, -32768))
    assertArrayEquals(byteArrayOf(0, 0, -1, 0x7f, 0, -128), bytes)
    assertArrayEquals(floatArrayOf(0f, 1f, -1f), Pcm.pcm16ToFloat(bytes))
  }

  @Test
  fun `ignores a trailing odd byte`() {
    assertEquals(1, Pcm.pcm16ToFloat(byteArrayOf(0, 0, 1)).size)
  }

  @Test
  fun `averages each window down to the target rate`() {
    val samples = floatArrayOf(0f, 1f, 0.5f, -1f, -0.5f, 0f)
    assertArrayEquals(floatArrayOf(0.5f, -0.5f), Pcm.downsample(samples = samples, fromRate = 48_000, toRate = 16_000))
  }

  @Test
  fun `leaves audio that is already at the target rate untouched`() {
    val samples = floatArrayOf(0.25f, 0.5f)
    assertSame(samples, Pcm.downsample(samples = samples, fromRate = 16_000, toRate = 16_000))
  }

  @Test
  fun `turns 48 kHz capture into a third as many 16 kHz samples`() {
    val capture = Pcm.pcm16Bytes(ShortArray(480) { 1000 })
    val mic = Pcm.toMicFormat(bytes = capture, fromRate = 48_000)
    assertEquals(160 * Pcm.BYTES_PER_SAMPLE, mic.size)
    assertTrue(Pcm.pcm16ToFloat(mic).all { it == 1000f / 32767 })
    assertSame(capture, Pcm.toMicFormat(bytes = capture, fromRate = 16_000))
  }

  @Test
  fun `measures the level as root mean square`() {
    assertEquals(0.0, Pcm.level(ByteArray(0)))
    assertEquals(0.0, Pcm.level(ByteArray(8)))
    assertEquals(1.0, Pcm.level(Pcm.pcm16Bytes(shortArrayOf(32767, -32768))), 1e-6)
  }

  @Test
  fun `the echo gate holds back quiet audio only while Gemini speaks`() {
    val quiet = Pcm.pcm16Bytes(ShortArray(16) { 300 })
    val loud = Pcm.pcm16Bytes(ShortArray(16) { 12_000 })
    assertSame(quiet, EchoGate.pass(chunk = quiet, isSpeaking = false))
    assertArrayEquals(ByteArray(quiet.size), EchoGate.pass(chunk = quiet, isSpeaking = true))
    assertSame(loud, EchoGate.pass(chunk = loud, isSpeaking = true))
  }
}
