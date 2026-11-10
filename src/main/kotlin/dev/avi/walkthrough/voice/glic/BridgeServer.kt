package dev.avi.walkthrough.voice.glic

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import dev.avi.walkthrough.net.HttpHeader
import dev.avi.walkthrough.net.HttpStatus
import java.io.IOException
import java.net.InetAddress
import java.net.InetSocketAddress
import java.util.concurrent.Executor

/**
 * The bridge's HTTP server: the JDK's own `com.sun.net.httpserver`, bound to 127.0.0.1 only, on a free port. Every
 * request goes to the [BridgeRouter] built for that port. No platform imports, so tests run it for real.
 *
 * Why not the IDE's built-in server (port 63342): that one is shared by every IDE on the machine, answers on every
 * loopback name, and puts its own origin checks and trust prompts in front of a handler, while this endpoint wants
 * one port per IDE run with its own token and nothing else in front of it.
 */
internal class BridgeServer private constructor(
  private val server: HttpServer
) {
  val port = BridgePort(server.address.port)

  fun stop() = server.stop(STOP_DELAY_SECONDS)

  private class Handler(
    private val router: () -> BridgeRouter,
    private val onError: (IOException) -> Unit
  ) {
    fun handle(exchange: HttpExchange) {
      try {
        val body = readBody(exchange)
        val response =
          if (body == null) {
            BridgeRouter.status(HttpStatus.PAYLOAD_TOO_LARGE)
          } else {
            router().route(request(exchange = exchange, body = body))
          }
        write(exchange = exchange, response = response)
      } catch (error: IOException) {
        onError(error)
      } finally {
        exchange.close()
      }
    }

    private fun request(
      exchange: HttpExchange,
      body: String
    ) = BridgeRequest(
      method = exchange.requestMethod,
      path = exchange.requestURI.rawPath,
      query = QueryString.parse(exchange.requestURI.rawQuery),
      authorization = exchange.requestHeaders.getFirst(HttpHeader.AUTHORIZATION),
      host = exchange.requestHeaders.getFirst(HttpHeader.HOST),
      body = body
    )

    /** The body as text, or null when it is larger than any call the extension makes. */
    private fun readBody(exchange: HttpExchange): String? {
      val bytes = exchange.requestBody.use { it.readNBytes(MAX_BODY_BYTES + 1) }
      val isTooLarge = bytes.size > MAX_BODY_BYTES
      return if (isTooLarge) {
        null
      } else {
        bytes.toString(Charsets.UTF_8)
      }
    }

    private fun write(
      exchange: HttpExchange,
      response: BridgeResponse
    ) {
      val headers = exchange.responseHeaders
      response.contentType?.let { headers.set(HttpHeader.CONTENT_TYPE, it) }
      response.headers.forEach { (name, value) -> headers.set(name, value) }
      val hasBody = response.body.isNotEmpty()
      val length =
        if (hasBody) {
          response.body.size.toLong()
        } else {
          NO_BODY
        }
      exchange.sendResponseHeaders(response.status, length)
      if (hasBody) {
        exchange.responseBody.use { it.write(response.body) }
      }
    }
  }

  companion object {
    private const val MAX_BODY_BYTES = 64 * 1024
    private const val STOP_DELAY_SECONDS = 0
    private const val BACKLOG = 16
    private const val ROOT = "/"
    private const val NO_BODY = -1L
    private val LOOPBACK = byteArrayOf(127, 0, 0, 1)

    /** Starts listening; [routerFor] builds the router once the port is known. Throws [IOException] if it cannot bind. */
    fun start(
      executor: Executor,
      routerFor: (BridgePort) -> BridgeRouter,
      onError: (IOException) -> Unit
    ): BridgeServer {
      val server = HttpServer.create(InetSocketAddress(InetAddress.getByAddress(LOOPBACK), 0), BACKLOG)
      val router by lazy { routerFor(BridgePort(server.address.port)) }
      val handler = Handler(router = { router }, onError = onError)
      server.createContext(ROOT, handler::handle)
      server.executor = executor
      server.start()
      return BridgeServer(server)
    }
  }
}
