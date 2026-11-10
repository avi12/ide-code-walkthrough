package dev.avi.walkthrough.ui

import com.intellij.openapi.Disposable
import com.intellij.ui.jcef.JBCefBrowser
import com.intellij.ui.jcef.utils.JBCefLocalRequestHandler
import com.intellij.ui.jcef.utils.JBCefStreamResourceHandler
import org.cef.handler.CefResourceHandler

/**
 * Serves `src/main/resources/web/` to JCEF from the plugin's classpath under a private origin, so pages load their
 * scripts (Mermaid included) as ordinary files and Chromium caches them. Nothing is fetched from the network.
 */
internal object WebResources {
  private const val PROTOCOL = "http"
  private const val AUTHORITY = "code-walkthrough.localhost"
  private const val ROOT = "/web/"

  /** The pages, plus everything they load. */
  private val files =
    WebPageKind.entries.map { it.file } +
      listOf(
        "chat.css",
        "chat.js",
        "step.css",
        "step.js",
        "common.css",
        "common.js",
        "vendor/marked.min.js",
        "vendor/purify.min.js",
        "vendor/mermaid.min.js"
      )

  fun url(page: WebPageKind) = "$PROTOCOL://$AUTHORITY/${page.file}"

  fun install(
    browser: JBCefBrowser,
    parent: Disposable
  ) {
    val handler = JBCefLocalRequestHandler(PROTOCOL, AUTHORITY)
    for (file in files) {
      handler.addResource(file) { open(file = file, parent = parent) }
    }
    browser.jbCefClient.addRequestHandler(handler, browser.cefBrowser)
  }

  private fun open(
    file: String,
    parent: Disposable
  ): CefResourceHandler {
    val stream =
      checkNotNull(WebResources::class.java.getResourceAsStream(ROOT + file)) { "Missing web resource $file" }
    return JBCefStreamResourceHandler(stream, mimeType(file), parent, emptyMap())
  }

  private fun mimeType(file: String) =
    when (file.substringAfterLast('.')) {
      "html" -> "text/html"
      "css" -> "text/css"
      "js" -> "text/javascript"
      else -> "application/octet-stream"
    }
}
