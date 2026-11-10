package dev.avi.walkthrough.tts

import java.io.ByteArrayOutputStream
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpTimeoutException
import java.net.http.WebSocket
import java.net.http.WebSocketHandshakeException
import java.nio.ByteBuffer
import java.time.Duration
import java.time.Instant
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CompletionStage
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/** What one synthesis request came back with. */
internal sealed interface ChunkOutcome {
  class Spoken(
    val audio: ByteArray,
    val words: List<SpokenWord>
  ) : ChunkOutcome

  /** The gateway turned the handshake down with this HTTP status, which a credential may fix. */
  data class Refused(
    val statusCode: Int
  ) : ChunkOutcome

  data class Failed(
    val reason: String
  ) : ChunkOutcome
}

/** One Read Aloud socket per request, as Edge opens it: speech.config, then the SSML, then frames until turn.end. */
internal class EdgeTtsSocket(
  private val client: HttpClient,
  private val timeout: Duration
) {
  fun speak(
    ssml: String,
    credential: TtsCredential
  ): ChunkOutcome {
    val collector = FrameCollector()
    val builder =
      client
        .newWebSocketBuilder()
        .connectTimeout(timeout)
        .header(USER_AGENT_HEADER, EdgeTtsConstants.EDGE_USER_AGENT)
    if (credential is TtsCredential.SignedIn) {
      builder.header(AUTHORIZATION_HEADER, "Bearer ${credential.token.value}")
    }
    val socket =
      when (val connection = connect(builder = builder, collector = collector)) {
        is Connection.Open -> connection.socket
        is Connection.Closed -> return connection.outcome
      }
    return try {
      // One send at a time: java.net.http refuses a second while the first is pending
      socket
        .sendText(Frames.configMessage(), true)
        .thenCompose { it.sendText(Frames.ssmlMessage(requestId = Frames.createId(), ssml = ssml), true) }
        .get(timeout.toMillis(), TimeUnit.MILLISECONDS)
      collector.outcome.get(timeout.toMillis(), TimeUnit.MILLISECONDS)
    } catch (exception: ExecutionException) {
      ChunkOutcome.Failed("Couldn't send the text to the Read Aloud service: ${exception.cause?.message}")
    } catch (exception: TimeoutException) {
      ChunkOutcome.Failed("The Read Aloud service did not finish within ${timeout.seconds} s (${exception.message})")
    } finally {
      socket.abort()
    }
  }

  private sealed interface Connection {
    class Open(
      val socket: WebSocket
    ) : Connection

    class Closed(
      val outcome: ChunkOutcome
    ) : Connection
  }

  private fun connect(
    builder: WebSocket.Builder,
    collector: FrameCollector
  ): Connection =
    try {
      Connection.Open(builder.buildAsync(synthesizeUri(), collector).get(timeout.toMillis(), TimeUnit.MILLISECONDS))
    } catch (exception: ExecutionException) {
      Connection.Closed(handshakeFailure(exception.cause ?: exception))
    } catch (exception: TimeoutException) {
      Connection.Closed(ChunkOutcome.Failed("The Read Aloud service did not answer (${exception.message})"))
    }

  private fun handshakeFailure(cause: Throwable): ChunkOutcome =
    when (cause) {
      is WebSocketHandshakeException -> {
        ChunkOutcome.Refused(cause.response.statusCode())
      }

      is HttpTimeoutException -> {
        ChunkOutcome.Failed("The Read Aloud service did not answer in time")
      }

      else -> {
        ChunkOutcome.Failed(
          "Couldn't reach the Read Aloud service: ${cause.message ?: cause.javaClass.simpleName}"
        )
      }
    }

  /** The three credentials ride the query string, which the gateway reads as readily as headers. */
  private fun synthesizeUri(): URI {
    val parameters =
      listOf(
        "Ocp-Apim-Subscription-Key" to EdgeTtsConstants.TRUSTED_CLIENT_TOKEN,
        "Sec-MS-GEC" to SecMsGec.at(Instant.now()).value,
        "Sec-MS-GEC-Version" to EdgeTtsConstants.SEC_MS_GEC_VERSION,
        "ConnectionId" to Frames.createId()
      )
    val query = parameters.joinToString("&") { (name, value) -> "$name=${URLEncoder.encode(value, Charsets.UTF_8)}" }
    return URI.create("${EdgeTtsConstants.SYNTHESIZE_URL}?$query")
  }

  private companion object {
    const val USER_AGENT_HEADER = "User-Agent"
    const val AUTHORIZATION_HEADER = "Authorization"
  }
}

/** Gathers one request's frames (each may arrive in parts) until turn.end. */
private class FrameCollector : WebSocket.Listener {
  val outcome = CompletableFuture<ChunkOutcome>()
  private val text = StringBuilder()
  private val binary = ByteArrayOutputStream()
  private val audio = ByteArrayOutputStream()
  private val words = mutableListOf<SpokenWord>()

  override fun onText(
    webSocket: WebSocket,
    data: CharSequence,
    last: Boolean
  ): CompletionStage<*>? {
    text.append(data)
    if (last) {
      handleText(text.toString())
      text.setLength(0)
    }
    webSocket.request(1)
    return null
  }

  override fun onBinary(
    webSocket: WebSocket,
    data: ByteBuffer,
    last: Boolean
  ): CompletionStage<*>? {
    val bytes = ByteArray(data.remaining()).also { data.get(it) }
    binary.writeBytes(bytes)
    if (last) {
      handleBinary(binary.toByteArray())
      binary.reset()
    }
    webSocket.request(1)
    return null
  }

  override fun onClose(
    webSocket: WebSocket,
    statusCode: Int,
    reason: String
  ): CompletionStage<*>? {
    outcome.complete(ChunkOutcome.Failed("Connection dropped before the audio finished ($statusCode $reason)"))
    return null
  }

  override fun onError(
    webSocket: WebSocket,
    error: Throwable
  ) {
    outcome.complete(
      ChunkOutcome.Failed("The Read Aloud connection failed: ${error.message ?: error.javaClass.simpleName}")
    )
  }

  private fun handleText(data: String) {
    val frame = Frames.parseText(data)
    when (frame.path) {
      FramePath.TURN_END -> {
        outcome.complete(ChunkOutcome.Spoken(audio = audio.toByteArray(), words = words.toList()))
      }

      FramePath.AUDIO_METADATA -> {
        when (val metadata = WordMetadata.parse(frame.body)) {
          is MetadataResult.Words -> words += metadata.words
          is MetadataResult.Malformed -> outcome.complete(ChunkOutcome.Failed(metadata.reason))
        }
      }

      else -> {
        return
      }
    }
  }

  private fun handleBinary(data: ByteArray) {
    val frame = Frames.parseBinary(data) ?: return
    val hasAudio = frame.path == FramePath.AUDIO && frame.audio.isNotEmpty()
    if (hasAudio) {
      audio.writeBytes(frame.audio)
    }
  }
}
