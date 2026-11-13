# ide-code-walkthrough: IntelliJ plugin (`intellij/`)

Run Gradle from this folder (`cd intellij && ./gradlew ...`); the root `CLAUDE.md` has the repo-wide rules.

A JetBrains IDE plugin (platform only, so IntelliJ IDEA, WebStorm and the rest):
a chat tool window that asks an installed coding-agent CLI how something in the
project works and renders the answer as a step-by-step walkthrough beside the
code, with Edge Read Aloud narration and replies into a PADE session

# Stack

- Kotlin, Gradle (wrapper, `./gradlew`), IntelliJ Platform Gradle Plugin 2,
  built against the local IDE in `%LOCALAPPDATA%/Programs/WebStorm` (override
  with `-PideHome=` or `IDE_HOME`)
- Depends only on `com.intellij.modules.platform`; never a language plugin
- JSON through Gson (bundled with the platform); no extra runtime dependency
  unless the platform lacks it
- The chat and the in-editor explanation are JCEF pages from
  `src/main/resources/web/`; Mermaid is vendored there, never fetched

# Layout

- `model/` the walkthrough data and the strong id types (`Types.kt`)
- `agent/` CLI detection, the headless runners, the walkthrough prompt and parser
- `tts/` the Edge Read Aloud client (a Kotlin port of
  `avi/reverse-engineer-edge-tts/src/lib/edge-tts`)
- `pade/` finding the PADE session the IDE was opened from and replying to it
- `voice/` hands-free voice through Gemini Live behind one `VoiceEngine` interface
  (`VoiceSession` picks the engine from the settings when a session starts):
  - the API-key engine (`ApiKeyVoiceEngine`, a Kotlin port of
    `avi/interview-prep/apps/gemini-live/src/lib/live-api`): mic and speakers via javax.sound,
    function calls that drive `WalkthroughSession`, briefings of the step on screen back to Gemini
  - `voice/glic/` the subscription engine (the default): a 127.0.0.1 endpoint
    (`com.sun.net.httpserver`, per-IDE-run token) that the Chrome extension pairs with; it serves
    the view as text, a JPEG of the step's editor and spoken nudges, takes the extension's state
    and caption reports, and turns Gemini's spoken cues (`VoiceCues.kt`) into the same
    `VoiceCommandRunner` calls
- `extension/` (TypeScript, WXT, zod) the Chrome MV3 extension that hosts Gemini's web client
  (gemini.google.com/glic) for the subscription engine; ported from
  `avi/interview-prep/apps/gemini-live` (bridge, relay, worker). The protocol's two halves are
  `voice/glic/BridgeProtocol.kt` and `extension/src/lib/plugin-api.ts`: change both together
- `net/` the java.net.http WebSocket plumbing `tts/` and `voice/` share
- `ui/` the tool window, the in-editor step view, actions
- `WalkthroughSession.kt` the one project service everything meets through:
  UI calls it, it publishes an immutable `SessionSnapshot` on `SessionListener.TOPIC`
- `Settings.kt` the application settings, typed accessors over `SettingsState`

# Kotlin rules (from `avi/winui-svelte/ide/webstorm`)

- [Kotlin style guide](https://developer.android.com/kotlin/style-guide) and
  [coding conventions](https://kotlinlang.org/docs/coding-conventions.html),
  with 2-space indent and 120 columns from `.editorconfig`
- No wildcard imports, sorted imports, no trailing commas, full-word names
- `val` over `var`, immutable collections, early returns, no `!!`
- A compound or comparing condition goes into a named boolean first
  (`val isInRange = ...; if (isInRange)`)
- The narrowest visibility: `internal` by default, `public` only for what
  `plugin.xml` names
- `by lazy` or an `object` instead of work at class load
- No comment that restates the code; KDoc only where the name and type do not
  say it
- Pure logic in plain files with no platform imports (unit-tested with JUnit 5),
  platform glue thin
- Strong types: an id, a name from a closed vocabulary or a bounded number is a
  `@JvmInline value class` or an `enum`, never a bare `String`/`Int` across a
  module boundary; results that can fail are a `sealed interface`, not a
  `Boolean` or a null that means two things
- Functions with 2+ parameters are called with named arguments when the
  arguments are not obvious from the values
- No blocking work on the EDT; long work on a pooled thread or a coroutine,
  UI updates through `invokeLater`
- Errors: no empty `catch`; catch the narrowest exception and turn it into a
  typed outcome

# Checks

Run after every change, all must pass:

- `./gradlew ktLint` (ktlint formatting + detekt correctness/complexity,
  `maxIssues: 0`); `./gradlew ktLintFix` formats first
- `./gradlew test`
- `./gradlew buildPlugin` (and `./gradlew verifyPlugin` before a release)
- After a change under `extension/`: `pnpm check:extension` (tsc, oxlint, vitest), and
  `pnpm test:extension-chain` for the whole chain in Chrome for Testing (fake plugin, stand-in
  glic page, temporary profile; it stops only the browser it started, by pid). Never contact the
  real gemini.google.com from a test

# Install

- `pnpm build:extension` builds the extension into `extension/.output/chrome-mv3`; the user
  loads it unpacked (README, "Install the Chrome extension"). Never install it into the user's
  Chrome yourself
- `pnpm install:plugin [--skip-build]` (from the repo root) (the winui-svelte installer, ported to
  `scripts/`): builds, then unpacks into the user's own WebStorm plugins folder
- It never closes WebStorm: while one runs it exits 2 and installs nothing
- Run it only when someone asks for the plugin to be installed; it is the one
  script that writes outside the repository

# Git

- `main`; digestible commits, one logical change each, message says what and why
