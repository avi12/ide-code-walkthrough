package dev.avi.walkthrough.voice.glic

import com.google.gson.JsonObject
import com.google.gson.JsonParser
import dev.avi.walkthrough.SessionSnapshot
import dev.avi.walkthrough.net.HttpStatus
import dev.avi.walkthrough.schema.JsonSchemas
import dev.avi.walkthrough.schema.SchemaName
import dev.avi.walkthrough.schema.SchemaResult
import dev.avi.walkthrough.voice.Speaker
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.concurrent.Executors

/** A handler that answers with fixed values and remembers what it was told. */
private class FakeHandler : BridgeHandler {
  val code = "code-from-the-pairing-page-1234"
  val run = RunId("run-1")
  val reports = mutableListOf<Pair<RunId, BridgeReport>>()
  var picture: Picture? = null
  var isPaired = false

  override fun pair(code: String): Pairing? {
    val isKnown = code == this.code && !isPaired
    if (!isKnown) {
      return null
    }
    isPaired = true
    return Pairing(token = TOKEN, run = run, title = "Code Walkthrough", brief = "Reply Ready.")
  }

  override fun session(run: RunId) =
    SessionState(
      isWanted = run == this.run,
      viewId = "v1",
      title = "Code Walkthrough",
      announcement = Announcement(id = 2, event = ClipEvent.WALKTHROUGH)
    )

  override fun view() = GlicViews.of(snapshot = SessionSnapshot.EMPTY, code = null)

  override fun picture() = picture

  override fun nudge(event: ClipEvent) = byteArrayOf(1, 2, 3).takeIf { event == ClipEvent.WALKTHROUGH }

  override fun report(
    run: RunId,
    report: BridgeReport
  ) {
    reports += run to report
  }

  companion object {
    val TOKEN = BridgeToken("the-token")
  }
}

internal class BridgeTokenTest {
  private val token = BridgeToken("s3cret")

  @Test
  fun `takes only the exact bearer token`() {
    assertTrue(token.authorizes("Bearer s3cret"))
    assertFalse(token.authorizes("Bearer s3cret2"))
    assertFalse(token.authorizes("bearer s3cret"))
    assertFalse(token.authorizes("s3cret"))
    assertFalse(token.authorizes(""))
    assertFalse(token.authorizes(null))
  }

  @Test
  fun `never shows itself, and fresh secrets differ`() {
    assertFalse("s3cret" in token.toString())
    assertFalse("abc" in PairingCode("abcdefgh").toString())
    assertTrue(Secrets.token().value != Secrets.token().value)
    assertTrue(Secrets.pairingCode().value.matches(Regex("[\\w-]{16,}")))
  }
}

internal class BridgeRouterTest {
  private val port = BridgePort(51_234)
  private val handler = FakeHandler()
  private val router = BridgeRouter(port = port, token = FakeHandler.TOKEN, handler = handler)
  private val host = "127.0.0.1:51234"
  private val bearer = "Bearer the-token"

  private fun request(
    path: String,
    method: String = BridgeRouter.GET,
    query: Map<String, String> = emptyMap(),
    authorization: String? = bearer,
    host: String? = this.host
  ) = router.route(
    BridgeRequest(method = method, path = path, query = query, authorization = authorization, host = host, body = "")
  )

  private fun post(
    path: String,
    body: String,
    authorization: String? = bearer
  ) = router.route(
    BridgeRequest(
      method = BridgeRouter.POST,
      path = path,
      query = emptyMap(),
      authorization = authorization,
      host = host,
      body = body
    )
  )

  private fun BridgeResponse.text() = body.toString(Charsets.UTF_8)

  @Test
  fun `answers only on its own host and port`() {
    assertEquals(HttpStatus.FORBIDDEN, request(BridgePaths.VIEW, host = "localhost:51234").status)
    assertEquals(HttpStatus.FORBIDDEN, request(BridgePaths.VIEW, host = "127.0.0.1:9999").status)
    assertEquals(HttpStatus.FORBIDDEN, request(BridgePaths.PAIR_PAGE, host = "evil.example").status)
    assertEquals(HttpStatus.FORBIDDEN, request(BridgePaths.VIEW, host = null).status)
  }

  @Test
  fun `serves the pairing page without a token, and it holds no secret`() {
    val page = request(BridgePaths.PAIR_PAGE, authorization = null)
    assertEquals(HttpStatus.OK, page.status)
    assertTrue(page.contentType.orEmpty().startsWith("text/html"))
    assertTrue(PairPage.INSTALLED_ATTRIBUTE in page.text())
    assertFalse("the-token" in page.text())
    assertEquals("no-referrer", page.headers["Referrer-Policy"])
    assertTrue(page.headers["Content-Security-Policy"].orEmpty().startsWith("default-src 'none'"))
  }

  @Test
  fun `trades the one-time code for the token once`() {
    val body = """{"code":"${handler.code}"}"""
    val paired = post(BridgePaths.PAIR, body = body, authorization = null)
    assertEquals(HttpStatus.OK, paired.status)
    val json = checkNotNull(parseBody(paired.text()))
    assertEquals("the-token", json.text("token"))
    assertEquals("run-1", json.text("run"))
    assertEquals("Reply Ready.", json.text("brief"))
    val again = post(BridgePaths.PAIR, body = body, authorization = null)
    assertEquals(HttpStatus.FORBIDDEN, again.status)
    val malformed = post(BridgePaths.PAIR, body = "nope", authorization = null)
    assertEquals(HttpStatus.BAD_REQUEST, malformed.status)
  }

  @Test
  fun `refuses every other call without the token`() {
    listOf(BridgePaths.SESSION, BridgePaths.VIEW, BridgePaths.FRAME, BridgePaths.CLIP).forEach { path ->
      assertEquals(HttpStatus.UNAUTHORIZED, request(path, authorization = null).status, path)
      assertEquals(HttpStatus.UNAUTHORIZED, request(path, authorization = "Bearer wrong").status, path)
    }
    assertEquals(
      HttpStatus.UNAUTHORIZED,
      post(BridgePaths.REPORT, body = "{}", authorization = null).status
    )
    assertTrue(handler.reports.isEmpty())
  }

  @Test
  fun `checks the method and the path`() {
    assertEquals(HttpStatus.METHOD_NOT_ALLOWED, request(BridgePaths.VIEW, method = BridgeRouter.POST).status)
    assertEquals(HttpStatus.METHOD_NOT_ALLOWED, request(BridgePaths.REPORT).status)
    assertEquals(HttpStatus.METHOD_NOT_ALLOWED, request(BridgePaths.PAIR).status)
    assertEquals(HttpStatus.NOT_FOUND, request("/code-walkthrough/api/secrets").status)
  }

  @Test
  fun `polls the session by run`() {
    val session = request(BridgePaths.SESSION, query = mapOf("run" to "run-1"))
    assertEquals(HttpStatus.OK, session.status)
    assertEquals(
      """{"isWanted":true,"viewId":"v1","title":"Code Walkthrough","announcement":{"id":2,"event":"walkthrough"}}""",
      session.text()
    )
    val stale = request(BridgePaths.SESSION, query = mapOf("run" to "old"))
    assertEquals(false, parseBody(stale.text())?.get("isWanted")?.asBoolean)
    assertEquals(HttpStatus.BAD_REQUEST, request(BridgePaths.SESSION).status)
  }

  @Test
  fun `serves the view as blocks`() {
    val view = checkNotNull(parseBody(request(BridgePaths.VIEW).text()))
    assertEquals(GlicViews.BASE_TITLE, view.text("title"))
    val first = view.getAsJsonArray("blocks")[0].asJsonObject
    assertEquals("heading", first.text("kind"))
  }

  @Test
  fun `every JSON response matches its response schema`() {
    val pairing = post(BridgePaths.PAIR, body = """{"code":"${handler.code}"}""", authorization = null)
    val session = request(BridgePaths.SESSION, query = mapOf("run" to "run-1"))
    val view = request(BridgePaths.VIEW)
    mapOf(
      SchemaName.BRIDGE_PAIR_RESPONSE to pairing,
      SchemaName.BRIDGE_SESSION_RESPONSE to session,
      SchemaName.BRIDGE_VIEW_RESPONSE to view
    ).forEach { (name, response) ->
      assertEquals(HttpStatus.OK, response.status, name.file)
      assertEquals(SchemaResult.Valid, JsonSchemas.validate(name, response.text()), name.file)
    }
  }

  @Test
  fun `a session with no announcement and a view with every block kind match their schemas`() {
    val idle = SessionState(isWanted = false, viewId = "", title = "", announcement = null)
    assertEquals(SchemaResult.Valid, JsonSchemas.validate(SchemaName.BRIDGE_SESSION_RESPONSE, BridgeJson.session(idle)))
    val blocks = BlockKind.entries.map { ViewBlock(kind = it, text = "x") }
    val view = BridgeJson.view(GlicView(id = "v", title = "T", blocks = blocks))
    assertEquals(SchemaResult.Valid, JsonSchemas.validate(SchemaName.BRIDGE_VIEW_RESPONSE, view))
    ClipEvent.entries.forEach { event ->
      val state = idle.copy(announcement = Announcement(id = 1, event = event))
      val json = BridgeJson.session(state)
      assertEquals(SchemaResult.Valid, JsonSchemas.validate(SchemaName.BRIDGE_SESSION_RESPONSE, json), event.id)
    }
  }

  @Test
  fun `every state the plugin knows is a state the report schema takes`() {
    LiveState.entries.forEach { state ->
      val body = """{"run":"r","kind":"state","state":"${state.id}"}"""
      assertEquals(SchemaResult.Valid, JsonSchemas.validate(SchemaName.BRIDGE_REPORT_REQUEST, body), state.id)
    }
  }

  @Test
  fun `serves the picture with its size, or nothing`() {
    assertEquals(HttpStatus.NO_CONTENT, request(BridgePaths.FRAME).status)
    handler.picture = Picture(jpeg = byteArrayOf(9, 9), width = 640, height = 480)
    val frame = request(BridgePaths.FRAME)
    assertEquals("image/jpeg", frame.contentType)
    assertEquals("640", frame.headers[BridgeRouter.WIDTH_HEADER])
    assertEquals("480", frame.headers[BridgeRouter.HEIGHT_HEADER])
    assertArrayEquals(byteArrayOf(9, 9), frame.body)
  }

  @Test
  fun `serves a nudge by event`() {
    assertEquals("audio/mpeg", request(BridgePaths.CLIP, query = mapOf("event" to "walkthrough")).contentType)
    assertEquals(HttpStatus.UNAVAILABLE, request(BridgePaths.CLIP, query = mapOf("event" to "answer")).status)
    assertEquals(HttpStatus.BAD_REQUEST, request(BridgePaths.CLIP, query = mapOf("event" to "dance")).status)
  }

  @Test
  fun `takes the reports it knows and refuses the rest`() {
    fun report(body: String) = post(BridgePaths.REPORT, body = body).status
    assertEquals(HttpStatus.NO_CONTENT, report("""{"run":"run-1","kind":"state","state":"live","detail":""}"""))
    assertEquals(
      HttpStatus.NO_CONTENT,
      report("""{"run":"run-1","kind":"caption","line":"p-0","speaker":"gemini","text":"Hi","isFinal":true}""")
    )
    assertEquals(HttpStatus.NO_CONTENT, report("""{"run":"run-1","kind":"closed"}"""))
    assertEquals(HttpStatus.BAD_REQUEST, report("""{"run":"run-1","kind":"state","state":"dancing"}"""))
    assertEquals(HttpStatus.BAD_REQUEST, report("""{"kind":"closed"}"""))
    assertEquals(
      HttpStatus.BAD_REQUEST,
      report("""{"run":"run-1","kind":"caption","speaker":"bot","text":"x","line":"1","isFinal":true}""")
    )
    assertEquals(HttpStatus.BAD_REQUEST, report("not json"))
    assertEquals(
      listOf(
        BridgeReport.State(state = LiveState.LIVE, detail = ""),
        BridgeReport.Caption(line = CaptionLineId("p-0"), speaker = Speaker.GEMINI, text = "Hi", isFinal = true),
        BridgeReport.Closed
      ),
      handler.reports.map { it.second }
    )
  }
}

internal class QueryStringTest {
  @Test
  fun `decodes names and values, keeps the first of a repeated name and skips malformed parts`() {
    assertEquals(
      mapOf("run" to "a b", "event" to "walkthrough", "empty" to ""),
      QueryString.parse("run=a+b&event=walkthrough&run=second&empty=&bad=%zz")
    )
    assertEquals(emptyMap<String, String>(), QueryString.parse(null))
  }
}

/** The real server on loopback, with the fake handler behind the real router. */
internal class BridgeServerTest {
  private val executor = Executors.newFixedThreadPool(2)
  private val server =
    BridgeServer.start(
      executor = executor,
      routerFor = { port -> BridgeRouter(port = port, token = FakeHandler.TOKEN, handler = FakeHandler()) },
      onError = { }
    )
  private val client = HttpClient.newHttpClient()
  private val origin = "http://127.0.0.1:${server.port.value}"

  @AfterEach
  fun stop() {
    server.stop()
    executor.shutdownNow()
  }

  private fun get(
    path: String,
    authorization: String? = null
  ): HttpResponse<String> {
    val builder = HttpRequest.newBuilder(URI.create("$origin$path"))
    authorization?.let { builder.header("Authorization", it) }
    return client.send(builder.build(), HttpResponse.BodyHandlers.ofString())
  }

  @Test
  fun `listens on 127_0_0_1 and routes through the token check`() {
    assertEquals(HttpStatus.OK, get(BridgePaths.PAIR_PAGE).statusCode())
    assertEquals(HttpStatus.UNAUTHORIZED, get(BridgePaths.VIEW).statusCode())
    val view = get(BridgePaths.VIEW, authorization = "Bearer the-token")
    assertEquals(HttpStatus.OK, view.statusCode())
    assertEquals("no-store", view.headers().firstValue("Cache-Control").orElse(null))
    assertNull(view.headers().firstValue("Access-Control-Allow-Origin").orElse(null))
  }

  @Test
  fun `refuses a body larger than any report`() {
    val request =
      HttpRequest
        .newBuilder(URI.create("$origin${BridgePaths.REPORT}"))
        .header("Authorization", "Bearer the-token")
        .POST(HttpRequest.BodyPublishers.ofString("x".repeat(70_000)))
        .build()
    assertEquals(HttpStatus.PAYLOAD_TOO_LARGE, client.send(request, HttpResponse.BodyHandlers.ofString()).statusCode())
  }
}

private fun parseBody(body: String) = JsonParser.parseString(body) as? JsonObject
