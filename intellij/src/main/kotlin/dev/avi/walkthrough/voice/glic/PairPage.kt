package dev.avi.walkthrough.voice.glic

/** Where to read how to install the Chrome extension; the settings page and the pairing page both link it. */
internal object GlicLinks {
  const val INSTALL_GUIDE = "https://github.com/avi12/ide-code-walkthrough#install-the-chrome-extension"
}

/**
 * The page "Start Voice Session" opens in the default browser. With the extension installed, its content script
 * marks the page ([INSTALLED_ATTRIBUTE]), trades the code in the address for the session, opens Gemini and closes
 * this tab; without it, the page shows how to install it. It loads nothing and holds no secret. Pure.
 */
internal object PairPage {
  /** Set by the extension's `pair.content.ts`; must match `INSTALLED_ATTRIBUTE` in `plugin-api.ts`. */
  const val INSTALLED_ATTRIBUTE = "data-code-walkthrough-extension"

  fun html() =
    """
    <!doctype html>
    <html lang="en">
    <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Code Walkthrough: Gemini Live</title>
    <style>
      :root { color-scheme: light dark; font-family: system-ui, sans-serif; line-height: 1.5; }
      body { max-width: 40rem; margin: 3rem auto; padding: 0 1rem; }
      code { font-family: ui-monospace, monospace; }
      html[$INSTALLED_ATTRIBUTE] .without-extension { display: none; }
      html:not([$INSTALLED_ATTRIBUTE]) .with-extension { display: none; }
      .warning { border-left: 4px solid #c60; padding-left: 0.75rem; }
    </style>
    </head>
    <body>
    <h1>Code Walkthrough: Gemini Live</h1>
    <section class="with-extension">
      <p id="extension-status">Starting Gemini Live in its own window...</p>
    </section>
    <section class="without-extension">
      <p>The Code Walkthrough Chrome extension is not installed in this browser, so Gemini cannot start.</p>
      <ol>
        <li>In the <code>ide-code-walkthrough</code> repository run <code>pnpm install</code>, then
          <code>pnpm build:extension</code>.</li>
        <li>Open <code>chrome://extensions</code>, turn on Developer mode, choose Load unpacked and pick
          <code>extension/.output/chrome-mv3</code>.</li>
        <li>Sign in to Google in this Chrome, then reload this page, or start the voice session again from the IDE.</li>
      </ol>
      <p>This page must open in that Chrome: make it the default browser, or paste this page's address into it.
        More in <a href="${GlicLinks.INSTALL_GUIDE}">the README</a>.</p>
      <p class="warning">The extension rides your Gemini subscription through Google's own web client, which Google
        doesn't offer for this use. Google may suspend an account that uses it.</p>
    </section>
    </body>
    </html>
    """.trimIndent()
}
