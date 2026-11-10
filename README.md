# Code Walkthrough

A JetBrains IDE plugin: a chat tool window that asks an installed coding-agent CLI how something in the project works and shows the answer as a step-by-step walkthrough beside the code, read aloud by an Edge voice. See `CLAUDE.md` for the layout, the rules and the checks.

```
./gradlew buildPlugin            # the plugin
pnpm install:plugin              # build and unpack into your WebStorm (never while WebStorm runs)
```

## Gemini Live voice

**Tools | Code Walkthrough | Start Voice Session** (Ctrl+Alt+Shift+G), or the mic button when **Mic button** is set to Gemini Live, starts a hands-free conversation that starts walkthroughs, moves through the steps and answers questions about the step on screen. It runs on one of two engines, picked in **Settings | Tools | Code Walkthrough | Gemini Live voice | Runs on**:

- **Your Gemini subscription** (the default): Gemini Live runs in your own Chrome, in Gemini's web client (`gemini.google.com/glic`), hosted by the Chrome extension in `intellij/extension/`. It needs the extension, installed as below.
- **Your Gemini API key**: the official Gemini Live API, inside the IDE, billed to your key.

> [!WARNING]
> The subscription engine rides your Gemini subscription through Google's own web client, which Google doesn't offer for this use. **Google may suspend or ban an account that uses it.** If you'd rather not risk your account, pick your API key instead.

### Install the Chrome extension

```
pnpm install
pnpm build:extension             # builds intellij/extension/.output/chrome-mv3
```

Then in Chrome: `chrome://extensions`, turn on Developer mode, **Load unpacked**, pick `intellij/extension/.output/chrome-mv3`. Sign in to Google in that Chrome. Rebuild and press the extension's reload button after a change.

Start Voice Session opens a page on `http://127.0.0.1:<port>/code-walkthrough/pair` in your **default browser**, so make that Chrome the default (or paste the page's address into it). Without the extension, that page shows these steps.

### How the subscription engine works

```
IDE: Start Voice Session
  -> plugin listens on 127.0.0.1:<free port> (com.sun.net.httpserver, a random token per IDE run)
  -> opens /code-walkthrough/pair?code=<one-time code> in the default browser
extension, pairing page: trades the code for the token (POST /api/pair), opens the Gemini window, closes the tab
extension, Gemini window:
  bridge (page world) plays Chrome's browser host for Gemini's web client
  worker types the brief with trusted keys (debugger), then starts Live
  every second: GET /api/session -> still wanted? view id? announcement?
    view id changed  -> GET /api/view (text) -> a new shared-tab id -> Gemini pulls the page content and a picture
    picture          -> GET /api/frame (a JPEG of the step's editor, painted from the JVM)
    announcement     -> GET /api/clip (an Edge voice line) played into the mic stream, so Gemini speaks
  captions ("You: ..." / "Gemini: ...") -> POST /api/report -> shown in the chat
plugin: Gemini's final caption lines -> spoken cues ("Starting a walkthrough: ...", "Showing the next step", ...)
  -> the same command runner the API-key engine's function calls use
```

- glic has no function calling, so the brief (`voice/glic/GlicBrief.kt`) teaches Gemini a few fixed English phrases, and `voice/glic/VoiceCues.kt` finds them in its captions. Questions about the step on screen Gemini answers itself, from the page content: the walkthrough's title, the step on screen with its numbered code, explanation and narration, and every step's summary.
- When a walkthrough (or a plain answer) arrives, the plugin bumps an announcement; the extension shares the new view, then plays a short spoken line ("The walkthrough is on screen now...") into the microphone stream, because Live only answers what it hears.
- Stop comes from the plugin (the next poll says the session is not wanted, and the worker closes the window) or from closing the Gemini window (the worker reports it). The worker also closes the window when the plugin stops answering for about ten seconds.
- The token stays in memory: never in a URL, the settings XML or the log. Every call but the pairing carries it; the server answers only on `127.0.0.1:<its port>` and sends no CORS headers.
- The extension is a port of `interview-prep/apps/gemini-live` (bridge, relay, worker, page content, typing), with the IDE in place of the VS Code tab.

### Tests

```
./gradlew test                  # cue parser, view text, token, routing, the real server on loopback
pnpm check:extension            # tsc, oxlint, vitest (pairing URL, captions, page content, schemas)
pnpm test:extension-chain       # the whole chain in Chrome for Testing
```

`test:extension-chain` builds the extension into `intellij/extension/.output-test`, starts Chrome for Testing (from `~/.cache/puppeteer/chrome`, or set `CHROME_FOR_TESTING`) headless, muted, with a fake microphone and a fresh temporary profile, serves a fake plugin endpoint, and answers every request to `gemini.google.com` with `intellij/extension/test/glic.test.html`, a stand-in for Gemini's client. It checks pairing, the brief typed with trusted keys, Live, the picture and the page content, a new view shared under a new tab id, the spoken nudge, captions growing and turning final, Live breaking and recovering, stop from the plugin, closing the window, a refused code, and an unavailable Gemini. It stops only the browser it started, by pid.

### Limits

- **The real Gemini path is unverified.** Nothing here ran against a signed-in `gemini.google.com`. Button labels, phrases and flag keys are Google's and can change; each is named once at the top of `intellij/extension/src/entrypoints/glic.content.ts`. The caption lines are read from `captions-scroller` (`intellij/extension/src/lib/captions-dom.ts`), also Google's markup.
- **Cues are heard, not called.** If Gemini paraphrases a cue, nothing happens; if it says one by accident, the IDE acts. The phrases are chosen to be unlikely in ordinary speech.
- Chrome shows its "is debugging this browser" bar on the Gemini window while the brief is typed.
- Chrome only, and the pairing page must open in the Chrome that has the extension.
