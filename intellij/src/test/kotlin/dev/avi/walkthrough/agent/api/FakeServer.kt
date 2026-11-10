package dev.avi.walkthrough.agent.api

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import java.util.concurrent.CopyOnWriteArrayList

internal data class SeenRequest(
  val method: String,
  val path: String,
  val authorization: String?,
  val body: String
)

internal data class Canned(
  val status: Int,
  val body: String
)

/** A local HTTP server on 127.0.0.1 that answers each path with a canned reply and remembers what it was sent. */
internal class FakeServer(
  private val replies: Map<String, Canned>
) : AutoCloseable {
  val seen = CopyOnWriteArrayList<SeenRequest>()
  private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)

  init {
    server.createContext("/") { exchange -> handle(exchange) }
    server.start()
  }

  val baseUrl get() = BaseUrl.of("http://127.0.0.1:${server.address.port}/v1")

  private fun handle(exchange: HttpExchange) {
    val body = exchange.requestBody.readAllBytes().toString(Charsets.UTF_8)
    val path = exchange.requestURI.path
    seen += SeenRequest(exchange.requestMethod, path, exchange.requestHeaders.getFirst("Authorization"), body)
    val canned = replies[path] ?: Canned(404, "{}")
    val bytes = canned.body.toByteArray(Charsets.UTF_8)
    exchange.responseHeaders.add("Content-Type", "application/json")
    exchange.sendResponseHeaders(canned.status, bytes.size.toLong())
    exchange.responseBody.use { it.write(bytes) }
  }

  override fun close() = server.stop(0)
}
