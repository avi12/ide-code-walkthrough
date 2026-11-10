package dev.avi.walkthrough.agent

import dev.avi.walkthrough.net.SocketOpening
import dev.avi.walkthrough.net.WebSockets
import dev.avi.walkthrough.net.WholeMessageListener
import dev.avi.walkthrough.tts.AccessToken
import java.net.http.HttpClient
import java.net.http.WebSocket
import java.time.Duration
import java.time.Instant
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CompletionStage
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicReference

/**
 * One `chat` call per connection on the Copilot hub (it refuses a second call on the same socket), the way
 * the Read Aloud socket does it (through [WebSockets]): handshake, call, then wait for the result, pinging so the hub's idle timer
 * never drops a long answer. [cancel] aborts the connection in flight.
 */
internal class CopilotHubSocket(
  private val client: HttpClient,
  private val timeout: Duration,
  private val answerTimeout: Duration
) {
  private val current = AtomicReference<HubCollector?>()

  fun cancel() {
    current.get()?.cancel()
  }

  fun chat(
    token: AccessToken,
    prompt: String
  ): HubOutcome {
    val ids = CopilotHubProtocol.CallIds.create()
    val collector = HubCollector()
    current.set(collector)
    val socket =
      when (val connection = connect(ids = ids, token = token, collector = collector)) {
        is Connection.Open -> connection.socket
        is Connection.Closed -> return connection.outcome
      }
    collector.attach(socket)
    return try {
      send(socket, CopilotHubProtocol.handshake)
      val isAccepted = collector.handshake.get(timeout.toMillis(), TimeUnit.MILLISECONDS)
      if (!isAccepted) {
        return collector.outcome.getNow(HubOutcome.Failed("The Copilot hub closed during the handshake"))
      }
      send(socket, CopilotHubProtocol.chatCall(ids = ids, prompt = prompt))
      awaitAnswer(socket = socket, collector = collector)
    } catch (exception: ExecutionException) {
      collector.outcome.getNow(HubOutcome.Failed("Couldn't send to Microsoft Copilot: ${exception.cause?.message}"))
    } catch (exception: TimeoutException) {
      HubOutcome.Failed("The Copilot hub did not answer within ${timeout.seconds} s (${exception.message})")
    } finally {
      current.compareAndSet(collector, null)
      socket.abort()
    }
  }

  private fun awaitAnswer(
    socket: WebSocket,
    collector: HubCollector
  ): HubOutcome {
    val deadline = Instant.now().plus(answerTimeout)
    while (true) {
      try {
        return collector.outcome.get(PING_INTERVAL.toMillis(), TimeUnit.MILLISECONDS)
      } catch (ignored: TimeoutException) {
        val isLate = Instant.now().isAfter(deadline)
        if (isLate) {
          return HubOutcome.Failed("Microsoft Copilot did not answer within ${answerTimeout.toMinutes()} min")
        }
        send(socket, CopilotHubProtocol.ping)
      }
    }
  }

  /** One send at a time: java.net.http refuses a second while the first is pending. */
  private fun send(
    socket: WebSocket,
    text: String
  ) {
    socket.sendText(text, true).get(timeout.toMillis(), TimeUnit.MILLISECONDS)
  }

  private sealed interface Connection {
    class Open(
      val socket: WebSocket
    ) : Connection

    class Closed(
      val outcome: HubOutcome
    ) : Connection
  }

  private fun connect(
    ids: CopilotHubProtocol.CallIds,
    token: AccessToken,
    collector: HubCollector
  ): Connection {
    val builder =
      client
        .newWebSocketBuilder()
        .connectTimeout(timeout)
        .header(ORIGIN_HEADER, CopilotHubProtocol.ORIGIN)
        .header(USER_AGENT_HEADER, CopilotHubProtocol.USER_AGENT)
    val opening =
      WebSockets.open(
        builder = builder,
        uri = CopilotHubProtocol.chatUri(ids = ids, token = token),
        listener = collector,
        timeout = timeout,
        serviceName = SERVICE_NAME
      )
    return when (opening) {
      is SocketOpening.Open -> Connection.Open(opening.socket)
      is SocketOpening.Refused -> Connection.Closed(refused(opening.statusCode))
      is SocketOpening.Failed -> Connection.Closed(HubOutcome.Failed(opening.reason))
    }
  }

  /** The hub turns away a stale or wrong-scope token with a 401. */
  private fun refused(statusCode: Int): HubOutcome =
    if (statusCode == HTTP_UNAUTHORIZED) {
      HubOutcome.TokenRefused
    } else {
      HubOutcome.Failed("The Copilot hub refused the connection (HTTP $statusCode)")
    }

  private companion object {
    const val SERVICE_NAME = "the Copilot hub"
    const val ORIGIN_HEADER = "Origin"
    const val USER_AGENT_HEADER = "User-Agent"
    const val HTTP_UNAUTHORIZED = 401
    val PING_INTERVAL: Duration = Duration.ofSeconds(10)
  }
}

/** Gathers the hub's records until the call's result. */
private class HubCollector : WholeMessageListener() {
  val handshake = CompletableFuture<Boolean>()
  val outcome = CompletableFuture<HubOutcome>()
  private val socket = AtomicReference<WebSocket?>()

  fun attach(webSocket: WebSocket) {
    socket.set(webSocket)
  }

  fun cancel() {
    end(HubOutcome.Cancelled)
    socket.get()?.abort()
  }

  override fun onWholeText(data: String) {
    CopilotHubProtocol.frames(data).forEach(::handle)
  }

  override fun onWholeBinary(data: ByteArray) = Unit

  override fun onClose(
    webSocket: WebSocket,
    statusCode: Int,
    reason: String
  ): CompletionStage<*>? {
    end(HubOutcome.Failed("The Copilot hub closed the connection ($statusCode $reason)"))
    return null
  }

  override fun onError(
    webSocket: WebSocket,
    error: Throwable
  ) {
    end(HubOutcome.Failed("The Copilot connection failed: ${error.message ?: error.javaClass.simpleName}"))
  }

  private fun handle(frame: HubFrame) {
    when (frame) {
      HubFrame.HandshakeAccepted -> handshake.complete(true)
      is HubFrame.Result -> end(frame.outcome)
      is HubFrame.Ended -> end(HubOutcome.Failed(frame.reason))
      HubFrame.Other -> Unit
    }
  }

  /** The first ending wins; a handshake still pending is released as refused. */
  private fun end(result: HubOutcome) {
    outcome.complete(result)
    handshake.complete(false)
  }
}
