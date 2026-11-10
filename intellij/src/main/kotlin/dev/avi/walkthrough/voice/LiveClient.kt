package dev.avi.walkthrough.voice

import dev.avi.walkthrough.net.SerialSender
import dev.avi.walkthrough.net.SocketOpening
import dev.avi.walkthrough.net.WebSockets
import dev.avi.walkthrough.net.WholeMessageListener
import java.net.http.HttpClient
import java.net.http.WebSocket
import java.time.Duration
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CompletionStage
import java.util.concurrent.Executor

internal enum class LiveConnection { CONNECTING, READY, RECONNECTING }

/** Why the session ended; [isSetupRejected] when the server closed before accepting the setup (key, model, quota). */
internal data class LiveClosure(
  val reason: String,
  val isSetupRejected: Boolean
)

/** What the session hears; called on the socket's threads, never the UI thread. */
internal interface LiveEvents {
  fun onConnection(connection: LiveConnection)

  /** Every event except the ones the client handles itself (setup, resumption, goAway). */
  fun onEvent(event: ServerEvent)

  fun onClosed(closure: LiveClosure)
}

/**
 * A Gemini Live session over the official BidiGenerateContent WebSocket, with the user's own API key: a Kotlin port of
 * the reference client's `session.ts`. On goAway it opens a second connection with the latest resumption handle and
 * switches over once that one is set up, so the conversation carries on. Never blocks the caller.
 */
internal class LiveClient(
  private val apiKey: GeminiApiKey,
  private val setup: (ResumeHandle?) -> ClientMessage,
  private val events: LiveEvents,
  private val executor: Executor
) {
  private val lock = Any()
  private var active: Link? = null
  private var resuming: Link? = null
  private var resumeHandle: ResumeHandle? = null
  private var isReady = false
  private var isStopped = false

  /** One connection: its socket and sender once open, and whether the server accepted its setup. */
  private class Link {
    @Volatile
    var socket: WebSocket? = null

    @Volatile
    var sender: SerialSender? = null

    @Volatile
    var wasSetUp = false

    fun close() {
      socket?.sendClose(WebSocket.NORMAL_CLOSURE, CLOSE_REASON_STOPPED)?.whenComplete { socket, _ -> socket?.abort() }
    }
  }

  fun start() {
    events.onConnection(LiveConnection.CONNECTING)
    val link = Link()
    synchronized(lock) { active = link }
    CompletableFuture.runAsync({ open(link) }, executor)
  }

  /** Sends on the live connection once it is set up; dropped before that and after [close], as in the reference. */
  fun send(message: ClientMessage) {
    val sender =
      synchronized(lock) {
        val canSend = isReady && !isStopped
        active?.sender.takeIf { canSend }
      } ?: return
    sender.send(message.json) { error ->
      finish(link = null, reason = "Couldn't send to Gemini: ${WebSockets.describe(error)}")
    }
  }

  fun close() {
    val links =
      synchronized(lock) {
        isStopped = true
        isReady = false
        listOfNotNull(active, resuming).also {
          active = null
          resuming = null
        }
      }
    links.forEach(Link::close)
  }

  /** Blocking; runs on [executor]. */
  private fun open(link: Link) {
    val opening =
      WebSockets.open(
        builder = httpClient.newWebSocketBuilder().connectTimeout(CONNECT_TIMEOUT),
        uri = LiveDefaults.socketUri(apiKey),
        listener = Listener(link),
        timeout = CONNECT_TIMEOUT,
        serviceName = SERVICE_NAME
      )
    when (opening) {
      is SocketOpening.Open -> {
        val sender = SerialSender(opening.socket)
        link.socket = opening.socket
        link.sender = sender
        val handle = synchronized(lock) { resumeHandle }
        sender.send(setup(handle).json) { error ->
          onLinkClosed(link = link, reason = "Setup not sent: ${WebSockets.describe(error)}")
        }
      }

      is SocketOpening.Refused -> {
        onLinkClosed(link = link, reason = "Gemini refused the connection (HTTP ${opening.statusCode})")
      }

      is SocketOpening.Failed -> {
        onLinkClosed(link = link, reason = opening.reason)
      }
    }
  }

  private fun handle(
    link: Link,
    event: ServerEvent
  ) {
    when (event) {
      ServerEvent.SetupComplete -> promote(link)
      is ServerEvent.Resumable -> synchronized(lock) { resumeHandle = event.handle }
      ServerEvent.GoAway -> resume()
      else -> events.onEvent(event)
    }
  }

  /** A connection is set up: it becomes the live one, replacing the one it resumes. */
  private fun promote(link: Link) {
    link.wasSetUp = true
    val replaced =
      synchronized(lock) {
        if (isStopped) {
          return
        }
        val isResumption = link === resuming
        val previous = active.takeIf { isResumption }
        if (isResumption) {
          active = link
          resuming = null
        }
        isReady = true
        previous
      }
    replaced?.close()
    events.onConnection(LiveConnection.READY)
  }

  private fun resume() {
    val link =
      synchronized(lock) {
        val isBusy = resuming != null || isStopped
        if (isBusy) {
          return
        }
        Link().also { resuming = it }
      }
    events.onConnection(LiveConnection.RECONNECTING)
    CompletableFuture.runAsync({ open(link) }, executor)
  }

  /** A connection ended: the session ends with it, unless it was an old one already replaced. */
  private fun onLinkClosed(
    link: Link,
    reason: String
  ) {
    val failure =
      synchronized(lock) {
        val isActiveAlone = link === active && resuming == null
        when {
          link === resuming -> "Reconnect failed: ${reason.ifEmpty { SESSION_ENDED }}"
          isActiveAlone -> reason.ifEmpty { SESSION_ENDED }
          else -> null
        }
      } ?: return
    finish(link = link, reason = failure)
  }

  private fun finish(
    link: Link?,
    reason: String
  ) {
    val links =
      synchronized(lock) {
        if (isStopped) {
          return
        }
        isStopped = true
        isReady = false
        listOfNotNull(active, resuming).also {
          active = null
          resuming = null
        }
      }
    links.forEach(Link::close)
    events.onClosed(LiveClosure(reason = reason, isSetupRejected = link?.wasSetUp == false))
  }

  /** Reads one connection's messages; the server sends its JSON as text or as binary frames. */
  private inner class Listener(
    private val link: Link
  ) : WholeMessageListener() {
    override fun onWholeText(data: String) = ServerMessages.parse(data).forEach { handle(link = link, event = it) }

    override fun onWholeBinary(data: ByteArray) = onWholeText(data.toString(Charsets.UTF_8))

    override fun onClose(
      webSocket: WebSocket,
      statusCode: Int,
      reason: String
    ): CompletionStage<*>? {
      onLinkClosed(link = link, reason = reason.ifEmpty { "$SESSION_ENDED (code $statusCode)" })
      return null
    }

    override fun onError(
      webSocket: WebSocket,
      error: Throwable
    ) = onLinkClosed(link = link, reason = "The Gemini connection failed: ${WebSockets.describe(error)}")
  }

  private companion object {
    const val SERVICE_NAME = "the Gemini Live API"
    const val SESSION_ENDED = "The session ended"
    const val CLOSE_REASON_STOPPED = "bye"
    val CONNECT_TIMEOUT: Duration = Duration.ofSeconds(15)
    val httpClient: HttpClient by lazy { HttpClient.newHttpClient() }
  }
}
