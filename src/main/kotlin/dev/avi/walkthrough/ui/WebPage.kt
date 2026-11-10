package dev.avi.walkthrough.ui

import com.intellij.ide.ui.LafManagerListener
import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.editor.colors.EditorColorsListener
import com.intellij.openapi.editor.colors.EditorColorsManager
import com.intellij.openapi.util.Condition
import com.intellij.openapi.util.Disposer
import com.intellij.ui.jcef.JBCefBrowser
import com.intellij.ui.jcef.JBCefBrowserBase
import com.intellij.ui.jcef.JBCefJSQuery
import org.cef.browser.CefBrowser
import org.cef.browser.CefFrame
import org.cef.handler.CefDisplayHandlerAdapter
import org.cef.handler.CefLoadHandlerAdapter
import javax.swing.JComponent

/**
 * One JCEF page from `web/` with its two-way bridge: [send] runs `WalkthroughHost.receive` in the page, and what the
 * page sends arrives in [onMessage] on the EDT. Follows the IDE theme while it lives.
 */
internal class WebPage(
  parent: Disposable,
  page: WebPageKind,
  private val onMessage: (PageMessage) -> Unit
) : Disposable {
  private val surface = page.surface

  // Inside an editor the page is drawn off screen, so it scrolls and clips with the text, and leaves the mouse
  // wheel to the editor (the page is as tall as its content, so it has nothing to scroll)
  private val browser: JBCefBrowser =
    if (page.surface == ThemeSurface.EDITOR) {
      JBCefBrowser
        .createBuilder()
        .setOffScreenRendering(true)
        .setMouseWheelEventEnable(false)
        .build()
    } else {
      JBCefBrowser.createBuilder().build()
    }

  // Created before the browser is shown, as JCEF requires
  private val query = JBCefJSQuery.create(browser as JBCefBrowserBase)

  /** The last message of each type, replayed when the page (re)loads; theme stays first. */
  private val latest = LinkedHashMap<OutgoingType, String>()
  private var isConnected = false

  @Volatile
  private var isDisposed = false

  val component: JComponent
    get() = browser.component

  init {
    Disposer.register(parent, this)
    Disposer.register(this, browser)
    Disposer.register(this, query)
    WebResources.install(browser = browser, parent = this)
    query.addHandler { raw ->
      PageMessages.parse(raw)?.let { message -> onEdt { onMessage(message) } }
      null
    }
    browser.jbCefClient.addLoadHandler(
      object : CefLoadHandlerAdapter() {
        override fun onLoadEnd(
          cefBrowser: CefBrowser,
          frame: CefFrame,
          httpStatusCode: Int
        ) {
          if (frame.isMain) {
            onEdt { connect() }
          }
        }
      },
      browser.cefBrowser
    )
    browser.jbCefClient.addDisplayHandler(
      object : CefDisplayHandlerAdapter() {
        // The embedded browser has no tooltip of its own; the IDE shows the page's titles as it shows any tooltip
        override fun onTooltip(
          cefBrowser: CefBrowser,
          text: String?
        ): Boolean {
          onEdt { component.toolTipText = text?.takeIf { it.isNotBlank() } }
          return true
        }
      },
      browser.cefBrowser
    )
    val connection = ApplicationManager.getApplication().messageBus.connect(this)
    connection.subscribe(LafManagerListener.TOPIC, LafManagerListener { pushTheme() })
    connection.subscribe(EditorColorsManager.TOPIC, EditorColorsListener { pushTheme() })
    pushTheme()
    browser.loadURL(WebResources.url(page))
  }

  fun send(
    type: OutgoingType,
    data: Any
  ) {
    val script = PageScript.receive(type = type, data = data)
    latest[type] = script
    if (isConnected) {
      execute(script)
    }
  }

  /** Moves keyboard focus into the page, so a script's `focus()` on a field takes effect. */
  fun focus() {
    browser.component.requestFocusInWindow()
    browser.cefBrowser.setFocus(true)
  }

  private fun connect() {
    execute(PageScript.connect(query.inject("message")))
    isConnected = true
    latest.values.forEach(::execute)
  }

  private fun pushTheme() {
    browser.setPageBackgroundColor(Css.color(IdeTheme.background(surface)))
    send(OutgoingType.THEME, IdeTheme.of(surface))
  }

  private fun execute(script: String) {
    val cefBrowser = browser.cefBrowser
    cefBrowser.executeJavaScript(script, cefBrowser.url, 0)
  }

  private fun onEdt(action: () -> Unit) {
    ApplicationManager.getApplication().invokeLater(action, Condition<Any?> { isDisposed })
  }

  override fun dispose() {
    isDisposed = true
  }
}
