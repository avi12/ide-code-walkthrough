package dev.avi.walkthrough.voice

import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import javax.sound.sampled.AudioFormat
import javax.sound.sampled.AudioSystem
import javax.sound.sampled.DataLine
import javax.sound.sampled.LineUnavailableException
import javax.sound.sampled.SourceDataLine
import javax.sound.sampled.TargetDataLine
import kotlin.concurrent.thread

/** Whether an audio device could be opened; no device (or a busy one) is a value, not an exception. */
internal sealed interface DeviceOpening<out T> {
  class Opened<T>(
    val device: T
  ) : DeviceOpening<T>

  data class Unavailable(
    val reason: String
  ) : DeviceOpening<Nothing>
}

private const val MILLISECONDS_PER_SECOND = 1000

private fun pcm16Mono(sampleRate: Int) = AudioFormat(sampleRate.toFloat(), Short.SIZE_BITS, 1, true, false)

/**
 * The system's default microphone through javax.sound, delivering 16 kHz 16-bit mono little-endian PCM in
 * [CHUNK_MILLISECONDS] chunks. Captures at 16 kHz when the device allows it, otherwise at a common rate and downsamples.
 */
internal class MicCapture private constructor(
  private val line: TargetDataLine,
  private val sampleRate: Int
) {
  @Volatile
  private var isOpen = true

  /** Starts a capture thread that hands each chunk to [onChunk] until [close]. */
  fun start(onChunk: (ByteArray) -> Unit) {
    val chunkBytes = sampleRate * CHUNK_MILLISECONDS / MILLISECONDS_PER_SECOND * Pcm.BYTES_PER_SAMPLE
    line.start()
    thread(isDaemon = true, name = "Code Walkthrough mic") {
      val buffer = ByteArray(chunkBytes)
      while (isOpen) {
        val read = line.read(buffer, 0, buffer.size)
        val hasAudio = read > 0 && isOpen
        if (hasAudio) {
          onChunk(Pcm.toMicFormat(bytes = buffer.copyOf(read), fromRate = sampleRate))
        }
      }
    }
  }

  fun close() {
    isOpen = false
    line.stop()
    line.close()
  }

  companion object {
    const val CHUNK_MILLISECONDS = 40
    private val CAPTURE_RATES = listOf(LiveDefaults.MIC_SAMPLE_RATE, 48_000, 44_100)

    fun open(): DeviceOpening<MicCapture> {
      val failures = mutableListOf<String>()
      for (rate in CAPTURE_RATES) {
        val format = pcm16Mono(rate)
        val info = DataLine.Info(TargetDataLine::class.java, format)
        if (!AudioSystem.isLineSupported(info)) {
          continue
        }
        try {
          val line = AudioSystem.getLine(info) as TargetDataLine
          line.open(format)
          return DeviceOpening.Opened(MicCapture(line = line, sampleRate = rate))
        } catch (exception: LineUnavailableException) {
          failures += exception.message ?: "busy"
        } catch (exception: IllegalArgumentException) {
          failures += exception.message ?: "unsupported format"
        }
      }
      val reason =
        failures.firstOrNull()?.let { "The microphone could not be opened: $it" }
          ?: "No microphone found; connect one or allow the IDE to use it (Windows privacy settings)"
      return DeviceOpening.Unavailable(reason)
    }
  }
}

/**
 * Plays Gemini's 24 kHz 16-bit mono PCM on the default output in arrival order, from a thread of its own. [flush]
 * drops what is queued and what the device still buffers, for barge-in. [onSpeaking] hears when sound starts and ends.
 */
internal class SpeakerPlayback private constructor(
  private val line: SourceDataLine
) {
  private val queue = LinkedBlockingQueue<Chunk>()
  private val generation = AtomicInteger()

  @Volatile
  private var isOpen = true

  @Volatile
  var isSpeaking = false
    private set

  private class Chunk(
    val generation: Int,
    val bytes: ByteArray
  )

  fun start(onSpeaking: (Boolean) -> Unit) {
    line.start()
    thread(isDaemon = true, name = "Code Walkthrough speaker") {
      while (isOpen) {
        val chunk = queue.poll(IDLE_POLL_MILLISECONDS, TimeUnit.MILLISECONDS)
        when {
          chunk == null -> finishSpeaking(onSpeaking)
          chunk.generation == generation.get() -> write(chunk = chunk, onSpeaking = onSpeaking)
          else -> Unit
        }
      }
    }
  }

  fun play(bytes: ByteArray) {
    queue.put(Chunk(generation = generation.get(), bytes = bytes))
  }

  fun flush() {
    generation.incrementAndGet()
    queue.clear()
    line.flush()
  }

  fun close() {
    isOpen = false
    queue.clear()
    line.stop()
    line.flush()
    line.close()
  }

  private fun write(
    chunk: Chunk,
    onSpeaking: (Boolean) -> Unit
  ) {
    if (!isSpeaking) {
      isSpeaking = true
      onSpeaking(true)
    }
    line.write(chunk.bytes, 0, chunk.bytes.size - chunk.bytes.size % Pcm.BYTES_PER_SAMPLE)
  }

  /** Nothing queued for a moment: let the device play out what it holds, then report the silence. */
  private fun finishSpeaking(onSpeaking: (Boolean) -> Unit) {
    if (!isSpeaking) {
      return
    }
    line.drain()
    val isStillQuiet = queue.isEmpty()
    if (isStillQuiet) {
      isSpeaking = false
      onSpeaking(false)
    }
  }

  companion object {
    private const val IDLE_POLL_MILLISECONDS = 120L
    private const val BUFFER_MILLISECONDS = 200

    fun open(): DeviceOpening<SpeakerPlayback> {
      val rate = LiveDefaults.SPEAKER_SAMPLE_RATE
      val format = pcm16Mono(rate)
      val bufferBytes = rate * BUFFER_MILLISECONDS / MILLISECONDS_PER_SECOND * Pcm.BYTES_PER_SAMPLE
      return try {
        val line = AudioSystem.getSourceDataLine(format)
        line.open(format, bufferBytes)
        DeviceOpening.Opened(SpeakerPlayback(line))
      } catch (exception: LineUnavailableException) {
        DeviceOpening.Unavailable("The speakers could not be opened: ${exception.message ?: "busy"}")
      } catch (exception: IllegalArgumentException) {
        DeviceOpening.Unavailable("No audio output plays 24 kHz sound: ${exception.message ?: "unsupported format"}")
      }
    }
  }
}

/** The mic and the speakers a voice session needs, opened together: both or neither. */
internal class AudioDevices(
  val mic: MicCapture,
  val speaker: SpeakerPlayback
) {
  companion object {
    fun open(): DeviceOpening<AudioDevices> {
      val speaker =
        when (val opening = SpeakerPlayback.open()) {
          is DeviceOpening.Opened -> opening.device
          is DeviceOpening.Unavailable -> return opening
        }
      return when (val opening = MicCapture.open()) {
        is DeviceOpening.Opened -> {
          DeviceOpening.Opened(AudioDevices(mic = opening.device, speaker = speaker))
        }

        is DeviceOpening.Unavailable -> {
          speaker.close()
          opening
        }
      }
    }
  }
}
