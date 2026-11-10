package dev.avi.walkthrough.pade

import com.intellij.openapi.util.SystemInfo
import java.io.Closeable
import java.io.FileNotFoundException
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.io.RandomAccessFile
import java.net.StandardProtocolFamily
import java.net.UnixDomainSocketAddress
import java.nio.channels.Channels
import java.nio.channels.SocketChannel
import java.time.Duration
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicLong

/**
 * Types a reply into the PADE agent session over PADE's IDE bridge (`docs/HANDOFF-pade-ide-bridge.md`): a named pipe
 * on Windows, a Unix socket elsewhere; one connection per reply. Never logs or reports the token.
 */
internal object PadeBridgeClient : PadeReplier {
  /** How long to keep retrying a pipe whose every instance is busy (PADE re-arms it between clients). */
  private val BUSY_RETRY_WINDOW: Duration = Duration.ofSeconds(2)
  private val BUSY_RETRY_INTERVAL: Duration = Duration.ofMillis(50)

  /**
   * The whole exchange's budget: PADE pastes the reply, lets the composer settle, then re-sends Enter until the agent
   * is seen working (`submitPastedPrompt`), which takes several seconds in the worst case.
   */
  private val EXCHANGE_TIMEOUT: Duration = Duration.ofSeconds(40)

  private val isWindows = SystemInfo.isWindows
  private val nextRequestId = AtomicLong(1)
  private val worker =
    Executors.newCachedThreadPool { runnable ->
      Thread(runnable, "PADE bridge").apply { isDaemon = true }
    }

  override fun send(
    link: PadeLink.Bridge,
    text: String
  ): PadeReplyOutcome {
    val sanitized = PadeBridgeProtocol.sanitize(text)
    if (sanitized.isEmpty()) {
      return PadeReplyOutcome.Failed("The reply is empty")
    }
    if (!PadeBridgeProtocol.isWithinSizeLimit(sanitized)) {
      return PadeReplyOutcome.Failed("The reply is longer than PADE accepts")
    }
    if (!PadeBridgeFiles.isBridgeEndpoint(link.endpoint, isWindows = isWindows)) {
      return PadeReplyOutcome.Failed("The PADE bridge endpoint is not one PADE creates")
    }
    val connection =
      when (val opened = open(link.endpoint)) {
        is Opening.Opened -> opened.connection
        Opening.Absent -> return PadeReplyOutcome.SessionGone
      }
    return exchange(connection, link, sanitized)
  }

  private fun exchange(
    connection: Connection,
    link: PadeLink.Bridge,
    text: String
  ): PadeReplyOutcome {
    val requestId = nextRequestId.getAndIncrement()
    val pending =
      worker.submit<PadeReplyOutcome> {
        PadeBridgeExchange.run(connection.input, connection.output, link, text, requestId)
      }
    return try {
      pending.get(EXCHANGE_TIMEOUT.toMillis(), TimeUnit.MILLISECONDS)
    } catch (_: TimeoutException) {
      pending.cancel(true)
      PadeReplyOutcome.Failed("PADE did not answer in ${EXCHANGE_TIMEOUT.seconds} seconds")
    } catch (exception: ExecutionException) {
      PadeReplyOutcome.Failed("The PADE bridge broke: ${exception.cause?.javaClass?.simpleName ?: "unknown error"}")
    } catch (_: InterruptedException) {
      Thread.currentThread().interrupt()
      PadeReplyOutcome.Failed("Sending to PADE was interrupted")
    } finally {
      connection.closeQuietly()
    }
  }

  private sealed interface Opening {
    data class Opened(
      val connection: Connection
    ) : Opening

    /** Nothing listens at the endpoint: PADE closed the bridge (or quit). */
    data object Absent : Opening
  }

  private class Connection(
    val input: InputStream,
    val output: OutputStream,
    private val resource: Closeable
  ) {
    fun closeQuietly() {
      try {
        resource.close()
      } catch (_: IOException) {
        // The exchange already has its outcome; a failed close changes nothing for the caller.
        return
      }
    }
  }

  private fun open(endpoint: PadeEndpoint): Opening {
    if (isWindows) {
      return openPipe(endpoint)
    }
    return openSocket(endpoint)
  }

  /**
   * Opens the pipe, retrying while it cannot be opened: between two clients PADE briefly has no instance waiting
   * (`ERROR_PIPE_BUSY`), and Windows words that error in the user's language, so it is not told apart from a pipe
   * that is gone. Still unopenable after the retry window means PADE no longer listens.
   */
  private fun openPipe(endpoint: PadeEndpoint): Opening {
    val deadline = System.nanoTime() + BUSY_RETRY_WINDOW.toNanos()
    while (true) {
      try {
        val pipe = RandomAccessFile(endpoint.value, "rw")
        return Opening.Opened(Connection(pipeInput(pipe), pipeOutput(pipe), pipe))
      } catch (_: FileNotFoundException) {
        val hasTimeLeft = System.nanoTime() < deadline
        if (!hasTimeLeft) {
          return Opening.Absent
        }
        Thread.sleep(BUSY_RETRY_INTERVAL.toMillis())
      }
    }
  }

  private fun openSocket(endpoint: PadeEndpoint): Opening =
    try {
      val channel = SocketChannel.open(StandardProtocolFamily.UNIX)
      channel.connect(UnixDomainSocketAddress.of(endpoint.value))
      Opening.Opened(Connection(Channels.newInputStream(channel), Channels.newOutputStream(channel), channel))
    } catch (_: IOException) {
      Opening.Absent
    }

  private fun pipeInput(pipe: RandomAccessFile) =
    object : InputStream() {
      override fun read() = pipe.read()

      override fun read(
        buffer: ByteArray,
        offset: Int,
        length: Int
      ) = pipe.read(buffer, offset, length)
    }

  private fun pipeOutput(pipe: RandomAccessFile) =
    object : OutputStream() {
      override fun write(byte: Int) = pipe.write(byte)

      override fun write(
        buffer: ByteArray,
        offset: Int,
        length: Int
      ) = pipe.write(buffer, offset, length)
    }
}
