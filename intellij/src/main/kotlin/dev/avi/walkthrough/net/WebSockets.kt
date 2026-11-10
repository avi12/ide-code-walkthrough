package dev.avi.walkthrough.net

import java.io.ByteArrayOutputStream
import java.net.URI
import java.net.http.HttpTimeoutException
import java.net.http.WebSocket
import java.net.http.WebSocketHandshakeException
import java.nio.ByteBuffer
import java.time.Duration
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CompletionStage
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/** How opening a WebSocket went; a handshake turned down keeps its HTTP status, which a credential may fix. */
internal sealed interface SocketOpening {
  class Open(
    val socket: WebSocket
  ) : SocketOpening

  data class Refused(
    val statusCode: Int
  ) : SocketOpening

  data class Failed(
    val reason: String
  ) : SocketOpening
}

/** The java.net.http WebSocket plumbing the Read Aloud and Gemini Live clients share. */
internal object WebSockets {
  /** Opens [uri], waiting up to [timeout]; [serviceName] (such as "the Read Aloud service") words the failures. */
  fun open(
    builder: WebSocket.Builder,
    uri: URI,
    listener: WebSocket.Listener,
    timeout: Duration,
    serviceName: String
  ): SocketOpening =
    try {
      SocketOpening.Open(builder.buildAsync(uri, listener).get(timeout.toMillis(), TimeUnit.MILLISECONDS))
    } catch (exception: ExecutionException) {
      handshakeFailure(cause = exception.cause ?: exception, serviceName = serviceName)
    } catch (exception: TimeoutException) {
      SocketOpening.Failed("${serviceName.capitalized()} did not answer (${exception.message})")
    }

  private fun handshakeFailure(
    cause: Throwable,
    serviceName: String
  ): SocketOpening =
    when (cause) {
      is WebSocketHandshakeException -> {
        SocketOpening.Refused(cause.response.statusCode())
      }

      is HttpTimeoutException -> {
        SocketOpening.Failed("${serviceName.capitalized()} did not answer in time")
      }

      else -> {
        SocketOpening.Failed("Couldn't reach $serviceName: ${cause.message ?: cause.javaClass.simpleName}")
      }
    }

  /** What went wrong, in words: the cause's message (a send failure arrives wrapped). */
  fun describe(error: Throwable): String {
    val cause = error.cause ?: error
    return cause.message ?: cause.javaClass.simpleName
  }

  private fun String.capitalized() = replaceFirstChar { it.uppercaseChar() }
}

/** Joins each message's fragments and hands on whole messages; asks for the next fragment after every one. */
internal abstract class WholeMessageListener : WebSocket.Listener {
  private val text = StringBuilder()
  private val binary = ByteArrayOutputStream()

  protected abstract fun onWholeText(data: String)

  protected abstract fun onWholeBinary(data: ByteArray)

  final override fun onText(
    webSocket: WebSocket,
    data: CharSequence,
    last: Boolean
  ): CompletionStage<*>? {
    text.append(data)
    if (last) {
      val message = text.toString()
      text.setLength(0)
      onWholeText(message)
    }
    webSocket.request(1)
    return null
  }

  final override fun onBinary(
    webSocket: WebSocket,
    data: ByteBuffer,
    last: Boolean
  ): CompletionStage<*>? {
    val bytes = ByteArray(data.remaining()).also { data.get(it) }
    binary.writeBytes(bytes)
    if (last) {
      val message = binary.toByteArray()
      binary.reset()
      onWholeBinary(message)
    }
    webSocket.request(1)
    return null
  }
}

/**
 * Sends text messages one after another: java.net.http refuses a second send while the first is pending, so each
 * waits for the one before it. Never blocks the caller.
 */
internal class SerialSender(
  private val socket: WebSocket
) {
  private val lock = Any()
  private var tail: CompletableFuture<Unit> = CompletableFuture.completedFuture(Unit)

  /** Queues [text]; [onFailure] hears why it could not be sent. */
  fun send(
    text: String,
    onFailure: (Throwable) -> Unit
  ) {
    synchronized(lock) {
      tail =
        tail
          .thenCompose { socket.sendText(text, true) }
          .handle { _, error ->
            if (error != null) {
              onFailure(error)
            }
          }
    }
  }
}
