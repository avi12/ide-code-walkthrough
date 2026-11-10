package dev.avi.walkthrough.agent.api

import dev.avi.walkthrough.net.HttpTimeouts
import java.io.IOException
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URI

/** Whether a local model server is running, by one quick TCP connect. */
internal object LocalServers {
  private const val HTTP_PORT = 80
  private const val HTTPS_PORT = 443

  /** Opens a connection to [host]:[port] within [timeoutMillis]; false when nothing answers. */
  fun interface Connect {
    fun connect(
      host: String,
      port: Int,
      timeoutMillis: Int
    ): Boolean
  }

  val tcp =
    Connect { host, port, timeoutMillis ->
      try {
        Socket().use { it.connect(InetSocketAddress(host, port), timeoutMillis) }
        true
      } catch (ignored: IOException) {
        false
      }
    }

  fun isReachable(
    baseUrl: BaseUrl,
    connect: Connect = tcp
  ): Boolean {
    val uri = URI.create(baseUrl.value)
    val port =
      when {
        uri.port != -1 -> uri.port
        uri.scheme == "https" -> HTTPS_PORT
        else -> HTTP_PORT
      }
    return connect.connect(uri.host, port, HttpTimeouts.PORT_PROBE_MILLIS)
  }
}
