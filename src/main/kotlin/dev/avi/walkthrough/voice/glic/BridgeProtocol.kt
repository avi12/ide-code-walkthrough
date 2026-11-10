package dev.avi.walkthrough.voice.glic

import com.google.gson.JsonArray
import com.google.gson.JsonNull
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import dev.avi.walkthrough.net.HttpStatus
import dev.avi.walkthrough.schema.JsonSchemas
import dev.avi.walkthrough.schema.SchemaName
import dev.avi.walkthrough.schema.SchemaResult
import dev.avi.walkthrough.voice.Speaker
import java.net.URLDecoder

/*
 * The localhost endpoint the Chrome extension talks to, as pure request -> response logic. The extension's half is
 * `extension/src/lib/plugin-api.ts`; the paths, field names and values here must match it.
 */

/** What a spoken nudge is about. */
internal enum class ClipEvent(
  val id: String
) {
  WALKTHROUGH("walkthrough"),
  ANSWER("answer");

  companion object {
    fun byId(id: String?) = entries.firstOrNull { it.id == id }
  }
}

/** The session as the extension's worker reports it. */
internal enum class LiveState(
  val id: String
) {
  OPENING("opening"),
  BRIEFING("briefing"),
  LIVE("live"),
  PAUSED("paused"),
  RECONNECTING("reconnecting"),
  FAILED("failed");

  companion object {
    fun byId(id: String?) = entries.firstOrNull { it.id == id }
  }
}

/** What the extension tells the plugin. */
internal sealed interface BridgeReport {
  data class State(
    val state: LiveState,
    val detail: String
  ) : BridgeReport

  /** One caption line, whole as far as it goes; [isFinal] once Gemini's page moved past it. */
  data class Caption(
    val line: CaptionLineId,
    val speaker: Speaker,
    val text: String,
    val isFinal: Boolean
  ) : BridgeReport

  /** The user closed the Gemini window. */
  data object Closed : BridgeReport
}

/** A spoken nudge to play, numbered so the extension plays each one once. */
internal data class Announcement(
  val id: Int,
  val event: ClipEvent
)

/** The plugin's side of the session, polled by the extension about once a second. */
internal data class SessionState(
  val isWanted: Boolean,
  val viewId: String,
  val title: String,
  val announcement: Announcement?
)

/** What the pairing hands the extension. */
internal data class Pairing(
  val token: BridgeToken,
  val run: RunId,
  val title: String,
  val brief: String
)

/** A JPEG and its size. */
internal class Picture(
  val jpeg: ByteArray,
  val width: Int,
  val height: Int
)

/** Answers the extension's calls; the router has checked the host and the token by then. */
internal interface BridgeHandler {
  /** Trades the pairing page's one-time code for the session; null when the code is unknown or used. */
  fun pair(code: String): Pairing?

  fun session(run: RunId): SessionState

  fun view(): GlicView

  fun picture(): Picture?

  /** The spoken nudge as MP3, or null when it could not be synthesized. */
  fun nudge(event: ClipEvent): ByteArray?

  fun report(
    run: RunId,
    report: BridgeReport
  )
}

internal data class BridgeRequest(
  val method: String,
  val path: String,
  val query: Map<String, String>,
  val authorization: String?,
  val host: String?,
  val body: String
)

internal class BridgeResponse(
  val status: Int,
  val contentType: String?,
  val body: ByteArray,
  val headers: Map<String, String> = emptyMap()
)

internal object BridgePaths {
  private const val PREFIX = "/code-walkthrough"
  const val PAIR_PAGE = "$PREFIX/pair"
  const val PAIR = "$PREFIX/api/pair"
  const val SESSION = "$PREFIX/api/session"
  const val VIEW = "$PREFIX/api/view"
  const val FRAME = "$PREFIX/api/frame"
  const val CLIP = "$PREFIX/api/clip"
  const val REPORT = "$PREFIX/api/report"
  const val CODE_PARAMETER = "code"
  const val HOST = "127.0.0.1"

  fun pairPageUrl(
    port: BridgePort,
    code: PairingCode
  ) = "http://$HOST:${port.value}$PAIR_PAGE?$CODE_PARAMETER=${code.value}"
}

/** Reads the extension's reports. Pure. */
internal object BridgeReports {
  private const val MAX_TEXT_CHARS = 4000
  private val SPEAKERS = mapOf("user" to Speaker.USER, "gemini" to Speaker.GEMINI)

  /** The run a report belongs to and the report, or null (and a log line) for anything that breaks the schema. */
  fun parse(body: String): Pair<RunId, BridgeReport>? {
    val json = validObject(name = SchemaName.BRIDGE_REPORT_REQUEST, what = "Bridge report", body = body) ?: return null
    val run = RunId(json.get("run").asString)
    val report =
      when (json.get("kind").asString) {
        "state" -> state(json)
        "caption" -> caption(json)
        else -> BridgeReport.Closed
      }
    return run to report
  }

  private fun state(json: JsonObject) =
    BridgeReport.State(
      state =
        checkNotNull(
          LiveState.byId(json.get("state").asString)
        ) { "The report schema lists a state the plugin lacks" },
      detail = json.text("detail").orEmpty().take(MAX_TEXT_CHARS)
    )

  private fun caption(json: JsonObject) =
    BridgeReport.Caption(
      line = CaptionLineId(json.get("line").asString),
      speaker =
        checkNotNull(
          SPEAKERS[json.get("speaker").asString]
        ) { "The report schema lists a speaker the plugin lacks" },
      text = json.get("text").asString.take(MAX_TEXT_CHARS),
      isFinal = json.get("isFinal").asBoolean
    )
}

/** The body as an object once it matches the schema [name]; otherwise null, and the violations are logged. */
internal fun validObject(
  name: SchemaName,
  what: String,
  body: String
): JsonObject? {
  val invalid = JsonSchemas.validate(name, body) as? SchemaResult.Invalid
  if (invalid != null) {
    JsonSchemas.log(what, invalid)
    return null
  }
  return JsonParser.parseString(body).asJsonObject
}

internal fun JsonObject.text(name: String): String? =
  get(name)?.takeIf { it.isJsonPrimitive && it.asJsonPrimitive.isString }?.asString

/** The JSON the extension reads. Pure. */
internal object BridgeJson {
  fun pairing(pairing: Pairing) =
    JsonObject()
      .apply {
        addProperty("token", pairing.token.value)
        addProperty("run", pairing.run.value)
        addProperty("title", pairing.title)
        addProperty("brief", pairing.brief)
      }.toString()

  fun session(state: SessionState) =
    JsonObject()
      .apply {
        addProperty("isWanted", state.isWanted)
        addProperty("viewId", state.viewId)
        addProperty("title", state.title)
        val announcement =
          state.announcement?.let {
            JsonObject().apply {
              addProperty("id", it.id)
              addProperty("event", it.event.id)
            }
          }
        add("announcement", announcement ?: JsonNull.INSTANCE)
      }.toString()

  fun view(view: GlicView) =
    JsonObject()
      .apply {
        addProperty("viewId", view.id)
        addProperty("title", view.title)
        val blocks = JsonArray()
        view.blocks.forEach { block ->
          blocks.add(
            JsonObject().apply {
              addProperty("kind", block.kind.id)
              addProperty("text", block.text)
            }
          )
        }
        add("blocks", blocks)
      }.toString()
}

/** Checks the host and the token, then hands each call to [handler]. Pure apart from what [handler] does. */
internal class BridgeRouter(
  private val port: BridgePort,
  private val token: BridgeToken,
  private val handler: BridgeHandler
) {
  private val expectedHost = "${BridgePaths.HOST}:${port.value}"

  fun route(request: BridgeRequest): BridgeResponse {
    val isOurHost = request.host == expectedHost
    if (!isOurHost) {
      return status(HttpStatus.FORBIDDEN)
    }
    return when (request.path) {
      BridgePaths.PAIR_PAGE -> onlyFor(request, GET) { html(PairPage.html()) }
      BridgePaths.PAIR -> onlyFor(request, POST) { pair(request.body) }
      else -> authorized(request)
    }
  }

  private fun authorized(request: BridgeRequest): BridgeResponse {
    val routes: Map<String, Pair<String, () -> BridgeResponse>> =
      mapOf(
        BridgePaths.SESSION to (GET to { session(request) }),
        BridgePaths.VIEW to (GET to { json(BridgeJson.view(handler.view())) }),
        BridgePaths.FRAME to (GET to ::picture),
        BridgePaths.CLIP to (GET to { nudge(request) }),
        BridgePaths.REPORT to (POST to { report(request.body) })
      )
    val (method, answer) = routes[request.path] ?: return status(HttpStatus.NOT_FOUND)
    if (!token.authorizes(request.authorization)) {
      return status(HttpStatus.UNAUTHORIZED)
    }
    return onlyFor(request, method, answer)
  }

  private fun onlyFor(
    request: BridgeRequest,
    method: String,
    answer: () -> BridgeResponse
  ) = if (request.method == method) {
    answer()
  } else {
    status(HttpStatus.METHOD_NOT_ALLOWED)
  }

  private fun pair(body: String): BridgeResponse {
    val request = validObject(name = SchemaName.BRIDGE_PAIR_REQUEST, what = "Bridge pair request", body = body)
    val code = request?.get("code")?.asString ?: return status(HttpStatus.BAD_REQUEST)
    val pairing = handler.pair(code) ?: return status(HttpStatus.FORBIDDEN)
    return json(BridgeJson.pairing(pairing))
  }

  private fun session(request: BridgeRequest): BridgeResponse {
    val run = request.query["run"]?.takeIf { it.isNotEmpty() }?.let(::RunId) ?: return status(HttpStatus.BAD_REQUEST)
    return json(BridgeJson.session(handler.session(run)))
  }

  private fun picture(): BridgeResponse {
    val picture = handler.picture() ?: return status(HttpStatus.NO_CONTENT)
    return BridgeResponse(
      status = HttpStatus.OK,
      contentType = "image/jpeg",
      body = picture.jpeg,
      headers = NO_STORE + mapOf(WIDTH_HEADER to "${picture.width}", HEIGHT_HEADER to "${picture.height}")
    )
  }

  private fun nudge(request: BridgeRequest): BridgeResponse {
    val event = ClipEvent.byId(request.query["event"]) ?: return status(HttpStatus.BAD_REQUEST)
    val audio = handler.nudge(event) ?: return status(HttpStatus.UNAVAILABLE)
    return BridgeResponse(status = HttpStatus.OK, contentType = "audio/mpeg", body = audio, headers = NO_STORE)
  }

  private fun report(body: String): BridgeResponse {
    val (run, report) = BridgeReports.parse(body) ?: return status(HttpStatus.BAD_REQUEST)
    handler.report(run = run, report = report)
    return status(HttpStatus.NO_CONTENT)
  }

  companion object {
    const val GET = "GET"
    const val POST = "POST"
    const val WIDTH_HEADER = "X-Image-Width"
    const val HEIGHT_HEADER = "X-Image-Height"
    private val NO_STORE = mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff")

    /** The pairing page loads nothing and sends no referrer, so its address (with the code) goes nowhere. */
    private val PAGE_HEADERS =
      NO_STORE +
        mapOf(
          "Content-Security-Policy" to "default-src 'none'; style-src 'unsafe-inline'",
          "Referrer-Policy" to "no-referrer"
        )

    fun status(code: Int) = BridgeResponse(status = code, contentType = null, body = ByteArray(0), headers = NO_STORE)

    private fun json(text: String) =
      BridgeResponse(
        status = HttpStatus.OK,
        contentType = "application/json; charset=utf-8",
        body = text.toByteArray(Charsets.UTF_8),
        headers = NO_STORE
      )

    private fun html(text: String) =
      BridgeResponse(
        status = HttpStatus.OK,
        contentType = "text/html; charset=utf-8",
        body = text.toByteArray(Charsets.UTF_8),
        headers = PAGE_HEADERS
      )
  }
}

/** `a=1&b=x%20y` as a map; the first value of a repeated name wins. Pure. */
internal object QueryString {
  fun parse(raw: String?): Map<String, String> {
    if (raw.isNullOrEmpty()) {
      return emptyMap()
    }
    return raw
      .split('&')
      .filter { it.isNotEmpty() }
      .mapNotNull { part ->
        val name = decode(part.substringBefore('=')) ?: return@mapNotNull null
        val value = decode(part.substringAfter('=', "")) ?: return@mapNotNull null
        name to value
      }.distinctBy { it.first }
      .toMap()
  }

  /** Null for a malformed escape such as `%zz`. */
  private fun decode(text: String): String? =
    try {
      URLDecoder.decode(text, Charsets.UTF_8)
    } catch (_: IllegalArgumentException) {
      null
    }
}
