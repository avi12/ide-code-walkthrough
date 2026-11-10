package dev.avi.walkthrough.net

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
}

/** The HTTP header names the plugin sets or reads. */
internal object HttpHeader {
  const val AUTHORIZATION = "Authorization"
  const val CONTENT_TYPE = "Content-Type"
  const val HOST = "Host"
  const val ORIGIN = "Origin"
  const val USER_AGENT = "User-Agent"
}
