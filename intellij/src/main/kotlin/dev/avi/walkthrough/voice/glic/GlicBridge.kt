package dev.avi.walkthrough.voice.glic

import com.intellij.openapi.Disposable
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.diagnostic.logger
import com.intellij.util.concurrency.AppExecutorUtil
import dev.avi.walkthrough.SessionSnapshot
import java.io.IOException

/** A project's subscription engine as the bridge sees it. Called on the bridge's threads. */
internal interface GlicClient {
  /** What the pairing hands the extension for [run]: the shared tab's title and the brief. */
  fun pairingFor(run: RunId): PairingDetails?

  fun session(): SessionState

  fun view(): GlicView

  fun picture(): Picture?

  fun nudge(event: ClipEvent): ByteArray?

  fun report(
    run: RunId,
    report: BridgeReport
  )

  /** Another project started a voice session and took the Gemini window over. */
  fun detached()
}

/** The shared tab's title and the brief, for the pairing. */
internal data class PairingDetails(
  val title: String,
  val brief: String
)

/** How starting the bridge for a session went. */
internal sealed interface BridgeStart {
  /** Open [url] in the browser: the extension pairs from there. */
  data class Ready(
    val url: String
  ) : BridgeStart

  data class Failed(
    val reason: String
  ) : BridgeStart
}

/**
 * The one localhost endpoint of this IDE run, started on the first voice session and shared by every project; only
 * one project's session is attached at a time (there is one Gemini window). Holds the per-run token in memory only.
 */
@Service(Service.Level.APP)
internal class GlicBridge : Disposable {
  private val token by lazy { Secrets.token() }
  private val lock = Any()
  private var server: BridgeServer? = null
  private var attached: Attachment? = null

  private class Attachment(
    val client: GlicClient,
    val run: RunId,
    var code: PairingCode?
  )

  private val handler =
    object : BridgeHandler {
      override fun pair(code: String): Pairing? {
        val paired =
          synchronized(lock) {
            val current = attached ?: return null
            val isKnownCode = current.code?.matches(code) == true
            if (!isKnownCode) {
              return null
            }
            current.code = null
            current
          }
        val details = paired.client.pairingFor(paired.run) ?: return null
        return Pairing(token = token, run = paired.run, title = details.title, brief = details.brief)
      }

      override fun session(run: RunId): SessionState {
        val client = clientOf(run) ?: return NOT_WANTED
        return client.session()
      }

      override fun view() = attachedClient()?.view() ?: GlicViews.of(snapshot = SessionSnapshot.EMPTY, code = null)

      override fun picture() = attachedClient()?.picture()

      override fun nudge(event: ClipEvent) = attachedClient()?.nudge(event)

      override fun report(
        run: RunId,
        report: BridgeReport
      ) {
        clientOf(run)?.report(run = run, report = report)
      }
    }

  private fun attachedClient() = synchronized(lock) { attached?.client }

  private fun clientOf(run: RunId) = synchronized(lock) { attached?.takeIf { it.run == run }?.client }

  /** Makes [client]'s session [run] the attached one, starting the server if needed. Blocking: binds a socket. */
  fun attach(
    client: GlicClient,
    run: RunId
  ): BridgeStart {
    val listening =
      try {
        running()
      } catch (error: IOException) {
        LOG.warn("Could not start the Gemini bridge", error)
        return BridgeStart.Failed("Could not listen on ${BridgePaths.HOST}: ${error.message}")
      }
    val code = Secrets.pairingCode()
    val replaced =
      synchronized(lock) {
        val previous = attached
        attached = Attachment(client = client, run = run, code = code)
        previous?.client?.takeIf { it !== client }
      }
    replaced?.detached()
    return BridgeStart.Ready(BridgePaths.pairPageUrl(port = listening.port, code = code))
  }

  fun detach(client: GlicClient) {
    synchronized(lock) {
      if (attached?.client === client) {
        attached = null
      }
    }
  }

  private fun running(): BridgeServer =
    synchronized(lock) {
      server ?: BridgeServer
        .start(
          executor = AppExecutorUtil.createBoundedApplicationPoolExecutor(EXECUTOR_NAME, MAX_THREADS),
          routerFor = { port -> BridgeRouter(port = port, token = token, handler = handler) },
          onError = { error -> LOG.debug("Gemini bridge request failed", error) }
        ).also { server = it }
    }

  override fun dispose() {
    synchronized(lock) {
      attached = null
      server.also { server = null }
    }?.stop()
  }

  companion object {
    private val LOG = logger<GlicBridge>()
    private const val EXECUTOR_NAME = "Code Walkthrough Gemini bridge"
    private const val MAX_THREADS = 4
    private val NOT_WANTED =
      SessionState(isWanted = false, viewId = "", title = GlicViews.BASE_TITLE, announcement = null)

    fun get() = service<GlicBridge>()
  }
}
