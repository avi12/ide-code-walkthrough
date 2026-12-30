# ide-code-walkthrough

Ask a coding agent how something in a project works and see the answer as a step-by-step walkthrough beside the
code, with narration. One repo, one folder per host:

- `jetbrains/` the JetBrains plugin (TypeScript, Svelte on `intellij-svelte`)
- `vscode/` the VS Code extension (TypeScript, Svelte webviews)
- `shared/` TypeScript used by the VS Code side: the walkthrough model, parser, prompt, tool loop and the
  Zod schemas that every boundary is checked against

# Rules for all of it

- Wording: every user-visible string is a key of `shared/src/i18n/_locales/en/messages.json` (with `he` and `fr`), read through `translate(key)`; never a literal in a component, notification or manifest (`docs/i18n.md`)
- Strong types: ids, names from a closed vocabulary and bounded numbers are branded types or unions, never a bare
  `string`/`number` across a module boundary; results that can fail are discriminated unions
- Zod schemas declare every boundary shape (types are `z.infer` of them, data is parsed with them) and are reused, not redeclared; wire contracts live in `shared/src/walkthrough/contracts/`
- SSOT/DRY: before writing a type, constant or helper, look in `shared/` first
- `main` branch, digestible commits, one logical change each

# Diagrams

A step's Mermaid diagram is never drawn by a web page. The one renderer is the Rust crate `shared/native` (`mermaid-svg`, on `mermaid-rs-renderer`: flowchart, sequence, class, state and ER diagrams, offline, no browser): JSON `{ source, palette }` on stdin, SVG on stdout. `shared/src/node/diagram/` runs it in a child process (never on the host's UI thread) and answers `{ kind: "svg" }` or, for what it cannot draw, `{ kind: "source" }`; the two presenters stay thin:

- JetBrains: `jetbrains/entrypoints/shared/step/Diagram.svelte` shows the SVG with the framework's `SvgImage` (scaled to the card's width, palette from `readThemeColors`, redrawn on a theme change) and the source in a read-only monospace `TextArea`
- VS Code: the chat page only posts `openDiagram`; the host opens the SVG in the built-in image preview beside the editor, or the source as a read-only text document (`utils/diagram/`)
- The binary is built by Cargo (rustup): `bun run build:renderer` builds it; `jetbrains` `bun run build` copies it to `public/native/` and `vscode` `bun run build` (and `dev`) to `assets/native/`, so a plugin or extension carries the binary of the machine that built it. Rust follows the house config in `shared/native` (`cargo clippy --all-targets -- -D warnings`, `cargo fmt --check`, `cargo test`)

# Speech to text

The chat's mic button uses the system's own voice typing where there is one: Windows (Win+H, `TextInputHost.exe`) and macOS (Edit > Start Dictation), opened by `shared/src/node/speech/system-dictation.ts` after focusing the prompt. Linux has none, so there it is our own offline engine, the Rust crate `shared/speech` (`speech-to-text`: cpal for the default microphone, candle running Whisper small, 8-bit, on the CPU; no `cfg` per OS, house lint config): `--model-dir <folder>`, JSON commands on stdin (`start`, `stop`, `cancel`), JSON events on stdout (`modelProgress`, `listening`, `level`, `transcribing`, `transcript`, `error`). It downloads the model (about 260 MB, pinned revisions, checked by size and SHA-256) into the host's folder on first use and touches the network for nothing else. The whole flow lives once in `shared/`; the two presenters stay thin:

- `shared/src/node/speech/` runs the binary (a content-named copy, one long-lived process per host, Zod-parsed events); `shared/src/host/core/voice-typing.ts` is the state machine (press, stop, download progress, errors in words, the transcript) behind the `mic` message
- The host tells the chat `voiceTyping` (the button's state, level and download) and `insertPrompt` (the text, put at the cursor by `insertAtSelection` in `shared/src/chat/insert-text.ts`); button wording and meter come from `shared/src/chat/voice.ts`
- JetBrains: `Composer.svelte` with native `IconButton`, `Spinner` and `ProgressBar`; the model lives in the IDE's system folder. VS Code: `ChatComposer.svelte` in the webview; the model lives in `globalStorageUri`
- `bun shared/scripts/build-renderer.ts <folder>` builds and ships the binary beside the diagram renderer on every OS. Rust checks as for `shared/native`, plus `cargo deny check`; `cargo test -- --ignored` with `SPEECH_MODEL_DIR` and `SPEECH_SAMPLE` transcribes a real recording

# Microsoft Copilot sign-in

Every IDE and OS gets the token the same way, from Microsoft's own sign-in server (OAuth code with PKCE, no Microsoft library or DLL): `shared/src/node/copilot/auth/web-token-source.ts`. Nobody is signed in until the user asks for it: a message with no account fails at once and `shared/src/host/agent-setup/copilot-account.ts` offers the sign-in in a notice with a button (`HostPorts.notifier.offer`), so no browser opens by itself. The button asks for the code in a browser nobody sees (Windows may already know the account), and opens Microsoft's own page only when that knows nobody. After that the refresh token is used, sealed by `shared/src/node/files/sealed-store.ts`.

The sign-in window and the profile it runs on are `shared/src/node/browser/sign-in-profile.ts`, the voices' and Copilot's alike.

What `sealed-store.ts` keeps, the voices' sign-ins included, is sealed with one key per user, kept by `shared/src/node/files/keyring/`: sealed to the account on Windows (DPAPI), in the login keychain on macOS, and on Linux in the desktop's keyring through `secret-tool`, or in an owner-only file where there is none.

# Reinstall after changes

After a bunch of modifications (a feature, a fix, a refactor that touches what ships), once the checks pass, reinstall both hosts so the user runs the new build:

- WebStorm: `bun run --filter code-walkthrough-jetbrains package`, then install the built plugin while WebStorm is closed
- VS Code: `bun run --filter code-walkthrough-vscode package` builds the `.vsix`, then `code --install-extension <the .vsix> --force`
- Say in one line which of the two went in; a skipped or failed one is reported, never implied done
- Not for docs-only or test-only edits

# Checks

- `shared/` and `vscode/`: `bun run check:shared`, `bun run check:vscode` (tsc, vitest, svelte-check), `bun run build:vscode`
- `bun run lint` (`avi12-lint`: oxlint, oxfmt, stylelint and ESLint for the Svelte files; the shared setup is `avi12/lint-config`, pinned in `package.json`, so fix the code, never the rules); `bun run lint:fix` applies the fixers
- Imports use `@/` from the repository root (`@/shared/src/model.ts`, `@/vscode/src/x.ts`), never `../`
- Exemptions live in config with a reason, never as a disable comment
- Type assertions are banned (`typescript/consistent-type-assertions`); the only exemptions are `shared/src/brand.ts` (`brand` and `brandOptional`, the one place a plain string or number becomes a brand) and `shared/src/trust.ts` (`trusted`, a host-built payload whose envelope alone is validated) and `vscode/test/support.ts` (fakes of VS Code's `ExtensionContext` and `WebviewView`); everything else uses guards, schemas, `satisfies` or typed helpers
- Naming (`.oxlintrc.json`, `naming/convention`): `allowedNames` hold names an outside format spells (the Anthropic and OpenAI request fields, PADE session records, the `Narration` class `common.js` hands out); `fileOverrides` cover `shared/src/node/pade/bridge/bridge-protocol.ts` (its keys are the wire reasons), `shared/src/agent/api/transports/anthropic-transport.test.ts` (its keys are the Effort values) and `vscode/test/mock/types/values.ts` (the fake of the VS Code API)
- Default exports (`no-restricted-exports`): allowed only where a framework loads a file by its default export, the entrypoints (`vscode/entrypoints/*/index.ts`, `jetbrains/entrypoints/*.ts`) and the framework configs (`vscode/vscode-svelte.config.ts`, `jetbrains/intellij-svelte.config.ts`)
- Stylelint: `custom-property-pattern` also accepts `--vscode-*` (VS Code spells its theme variables in camelCase) and `.stylelintrc.json` repeats `ignoreFiles`, which stylelint does not inherit through `extends`
- Positional parameters (`house/positional-parameters`): 2+ parameters take one destructured object; the one exemption is the fake of the VS Code API (`vscode/test/mock/api/editor.ts`, `vscode/test/mock/api/webview.ts`, `vscode/test/mock/types/uri.ts`), whose `Uri.joinPath`, `TextEditor.reveal`, `setDecorations` and `select` must keep the real API's positional signatures so the extension code under test calls them unchanged
- `shared/src/i18n/translator.ts` is exempt from `house/positional-parameters`: `translate(name, substitutions)` keeps the shape of `chrome.i18n.getMessage`, which every call site reads
- Cross-plugin imports (`no-restricted-imports`): nothing outside `vscode/` imports `@/vscode/**`; shared code lives in `shared/` and is imported as `@ide-code-walkthrough/shared/<entry>`. There is no exemption

# Dependencies

Updated by hand; Dependabot is off. Held back, each for its reason:

- `typescript` 5: the lint and check toolchain is pinned to it
- `@types/node` 24: the engine is Node 24
- `svelte` 5.58.0 in `jetbrains/`: the peer range of the published `intellij-svelte` ends there
- `oxfmt` 0.83: 0.84 formats `.svelte` files itself, which would rewrite nearly all of them
