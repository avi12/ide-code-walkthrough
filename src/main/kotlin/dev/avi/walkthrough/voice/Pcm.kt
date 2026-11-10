package dev.avi.walkthrough.voice

import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.roundToInt
import kotlin.math.sqrt

/** 16-bit little-endian PCM conversions, ported from the reference client's `pcm.ts`. Pure. */
internal object Pcm {
  private const val PCM16_MAX = 0x7fff
  private const val PCM16_MIN = -0x8000
  const val BYTES_PER_SAMPLE = 2

  fun floatToPcm16(samples: FloatArray): ShortArray =
    ShortArray(samples.size) { index ->
      val clamped = samples[index].coerceIn(-1f, 1f)
      val scaled =
        if (clamped < 0) {
          clamped * -PCM16_MIN
        } else {
          clamped * PCM16_MAX
        }
      scaled.roundToInt().toShort()
    }

  /** Reads little-endian samples; a trailing odd byte is ignored. */
  fun pcm16ToFloat(bytes: ByteArray): FloatArray {
    val buffer = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
    return FloatArray(bytes.size / BYTES_PER_SAMPLE) { index ->
      val sample = buffer.getShort(index * BYTES_PER_SAMPLE).toInt()
      if (sample < 0) {
        sample.toFloat() / -PCM16_MIN
      } else {
        sample.toFloat() / PCM16_MAX
      }
    }
  }

  fun pcm16Bytes(pcm: ShortArray): ByteArray {
    val buffer = ByteBuffer.allocate(pcm.size * BYTES_PER_SAMPLE).order(ByteOrder.LITTLE_ENDIAN)
    pcm.forEach { buffer.putShort(it) }
    return buffer.array()
  }

  /** Averages each window down to [toRate]; audio already at or below it comes back as is. */
  fun downsample(
    samples: FloatArray,
    fromRate: Int,
    toRate: Int
  ): FloatArray {
    if (fromRate <= toRate) {
      return samples
    }
    val ratio = fromRate.toDouble() / toRate
    return FloatArray((samples.size / ratio).toInt()) { outIndex ->
      val start = (outIndex * ratio).toInt()
      val end = minOf(samples.size, ((outIndex + 1) * ratio).toInt())
      var sum = 0f
      for (index in start until end) {
        sum += samples[index]
      }
      sum / maxOf(1, end - start)
    }
  }

  /** Any capture rate to the mic format the Live API takes: 16 kHz 16-bit little-endian PCM. */
  fun toMicFormat(
    bytes: ByteArray,
    fromRate: Int
  ): ByteArray {
    if (fromRate == LiveDefaults.MIC_SAMPLE_RATE) {
      return bytes
    }
    val samples = downsample(samples = pcm16ToFloat(bytes), fromRate = fromRate, toRate = LiveDefaults.MIC_SAMPLE_RATE)
    return pcm16Bytes(floatToPcm16(samples))
  }

  /** The root mean square of the samples, 0 (silence) to 1 (full scale). */
  fun level(bytes: ByteArray): Double {
    val samples = pcm16ToFloat(bytes)
    if (samples.isEmpty()) {
      return 0.0
    }
    val sumOfSquares = samples.sumOf { it.toDouble() * it }
    return sqrt(sumOfSquares / samples.size)
  }
}

/**
 * The JVM has no echo cancellation, so while Gemini speaks through the speakers the mic would hear it and Gemini
 * would interrupt itself. While it speaks, only audio clearly louder than an echo (the user talking over it) gets
 * through; the rest is sent as silence, which keeps the stream's timing. Quiet speech waits until Gemini stops.
 */
internal object EchoGate {
  /** About -20 dBFS: a voice close to the mic, well above speaker bleed at a normal volume. */
  const val BARGE_IN_LEVEL = 0.1

  fun pass(
    chunk: ByteArray,
    isSpeaking: Boolean
  ): ByteArray {
    val isUserTalkingOver = Pcm.level(chunk) >= BARGE_IN_LEVEL
    val isHeard = !isSpeaking || isUserTalkingOver
    return if (isHeard) {
      chunk
    } else {
      ByteArray(chunk.size)
    }
  }
}
