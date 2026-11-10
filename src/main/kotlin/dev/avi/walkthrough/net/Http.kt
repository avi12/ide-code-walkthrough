package dev.avi.walkthrough.net
import java.time.Duration

/** The HTTP status codes the plugin sends or reacts to. */
internal object HttpStatus {
  const val OK = 200
  const val NO_CONTENT = 204
  const val BAD_REQUEST = 400
  const val UNAUTHORIZED = 401
  const val FORBIDDEN = 403
  const val NOT_FOUND = 404
  const val METHOD_NOT_ALLOWED = 405
  const val PAYLOAD_TOO_LARGE = 413
  const val TOO_MANY_REQUESTS = 429
  const val UNAVAILABLE = 503
  const val OVERLOADED = 529
}

/** The HTTP header names the plugin sets or reads. */
internal object HttpHeader {
  const val ACCEPT = "Accept"
  const val ANTHROPIC_VERSION = "anthropic-version"
  const val AUTHORIZATION = "Authorization"
  const val CONTENT_TYPE = "Content-Type"
  const val HOST = "Host"
  const val ORIGIN = "Origin"
  const val USER_AGENT = "User-Agent"
  const val X_API_KEY = "x-api-key"
}

/** The media types the plugin sends or expects. */
internal object MediaType {
  const val JSON = "application/json"
}

/** The media types the plugin sends. */
internal object MediaType {
  const val JSON = "application/json"
}

/** How long the plugin waits on an HTTP service. */
internal object HttpTimeouts {
  val CHAT_CONNECT: Duration = Duration.ofSeconds(10)

  /** A whole reply from a model: slow local models can take minutes. */
  val CHAT_REPLY: Duration = Duration.ofMinutes(5)

  /** Asking a server what models it has; short so a closed port never stalls a picker. */
  val DISCOVERY: Duration = Duration.ofMillis(1500)

  /** Opening a TCP connection to see whether a local server is running. */
  const val PORT_PROBE_MILLIS = 300
}
