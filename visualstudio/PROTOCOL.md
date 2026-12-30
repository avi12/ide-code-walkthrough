# Visual Studio port: how the two halves talk

The Visual Studio extension has two halves:

- `visualstudio/extension/` - the C# VSIX (in-process VSSDK `AsyncPackage`). It owns everything that is Visual
  Studio: the two tool windows (Chat, Step) hosting WebView2, the commands and their keys, the editor (opening a file,
  lighting lines, the selection), the theme, secrets (DPAPI) and the dialogs.
- `visualstudio/host/` - the TypeScript host, compiled with `bun build --compile` to `CodeWalkthroughHost.exe` and
  shipped inside the VSIX. It runs the very same `CoreHost` as VS Code (`vscode/utils/host/core-host.ts`) behind a
  `HostPorts` built from the messages below. Everything that is not Visual Studio (agents, walkthrough logic,
  narration, PADE, recents, settings) lives here and is shared with VS Code.

The Chat and Step pages are the VS Code extension's Svelte pages, unchanged: the whole of `vscode/out/pages` (built by
`bun run build:vscode`: `chat.js`, `chat.css`, `step.js`, `step.css` and their chunks) is copied to
the VSIX's `pages/` folder and served from `https://code-walkthrough.local/` (WebView2
`SetVirtualHostNameToFolderMapping`). Each page's HTML is the VS Code shell without its CSP:
`<div id="app"></div>`, `<link rel="stylesheet" href="<page>.css">`, `<script type="module" src="<page>.js">`. The
host plays and records itself (the pages send `clipPlay` and the like and follow `clipState`). Outside VS Code a page sends by dispatching a `walkthrough:sent` `CustomEvent` on `window`
(`detail` is the message) and receives through `window` `message` events (`event.data` is the message), so the C#
side injects a shim that bridges both to `chrome.webview`.

## Transport

The extension starts the host with stdin and stdout redirected. Each message is one line of UTF-8 JSON ended by `\n`.
Stderr is the host's log (the extension writes it to the "Code Walkthrough" Output pane).

- Request: `{"id": <positive integer>, "method": "<name>", "params": {...}}` - answered once
- Response: `{"id": <same>, "result": <value or null>}` or `{"id": <same>, "error": "<message>"}`
- Notification: `{"method": "<name>", "params": {...}}` - no `id`, no answer

Either side may send requests and notifications. Ids are per sender. A line that is not valid JSON, or names an
unknown method, is logged and ignored (an unknown request is answered with an error).

Paths: absolute, forward slashes (`C:/src/app/Program.cs`). Lines: 0-based, `endLine` inclusive.

## Extension to host

| Method         | Kind                | Params                                                                                                   | What the host does                                                                                                                                                                                                                                                                   |
| -------------- | ------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `start`        | notification, first | `{ root: string \| null, version: string, locale: string }`                                              | Sets the catalog locale to `locale` (Visual Studio's UI language as a BCP 47 tag, `he-IL`; absent keeps the last), then builds the `CoreHost`. `root` is the solution's (or open folder's) directory, null when nothing is open                                                      |
| `root/changed` | notification        | `{ root: string \| null }`                                                                               | A solution opened or closed: dispose the host, build a new one                                                                                                                                                                                                                       |
| `page/ready`   | notification        | `{ page: "chat" \| "step" }`                                                                             | A page (re)loaded; the host's own `ready` message from the page still follows as `page/message`                                                                                                                                                                                      |
| `page/message` | notification        | `{ page: "chat" \| "step", message: <the page's raw message> }`                                          | `parseWebviewMessage`, then `CoreHost.receive`                                                                                                                                                                                                                                       |
| `ask`          | notification        | `{ selection: { file: string, startLine: number, endLine: number, isEndAtLineStart: boolean } \| null }` | `focusPrompt` with `selectionQuestion` for the selection (file made root-relative), or null                                                                                                                                                                                          |
| `command`      | notification        | `{ name: CommandName }`                                                                                  | Runs it (below)                                                                                                                                                                                                                                                                      |
| `apiProviders` | request             | `{}`                                                                                                     | `[{ id, displayName }]` of the providers whose key can be set (as VS Code's picker lists them)                                                                                                                                                                                       |
| `apiKey/set`   | request             | `{ provider: string, key: string }`                                                                      | Saves it, refreshes agents, result null                                                                                                                                                                                                                                              |
| `apiKey/clear` | request             | `{ provider: string }`                                                                                   | Clears it, refreshes agents                                                                                                                                                                                                                                                          |
| `voices`       | request             | `{}`                                                                                                     | The first list of the voice picker, `{ prompt, current: string \| null, isFilterable, options: [{ value, label, detail, isAvailable, next }] }`: `next` is the list that follows an option, null when its `value` is the voice; an option that is not available says why in `detail` |
| `voice/choose` | request             | `{ voice: string }`                                                                                      |                                                                                                                                                                                                                                                                                      |
| `replyToStep`  | request             | `{ text: string }`                                                                                       | `session.reply(text)`                                                                                                                                                                                                                                                                |
| `shutdown`     | notification        | `{}`                                                                                                     | Dispose and exit 0                                                                                                                                                                                                                                                                   |

`CommandName`: `next`, `previous`, `cancel`, `reset`, `narrate`, `showStep`, `toggleEditor`, `refreshAgents`,
`clearRecents`.

## Host to extension

| Method           | Kind         | Params                                                               | What the extension does                                                                                                                               |
| ---------------- | ------------ | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `page/post`      | notification | `{ page: "chat" \| "step", message: <host message> }`                | `PostWebMessageAsJson(message)` to that page, queued until the page is ready                                                                          |
| `window/show`    | notification | `{ page: "chat" \| "step", focusPrompt: boolean }`                   | Shows (and focuses) that tool window                                                                                                                  |
| `editor/show`    | notification | `{ file: string, step: Span \| null, focus: Span \| null }`          | Opens `file` (preview tab, keeps focus where it was), lights `step` as the step and `focus` on top as the sentence, scrolls `focus ?? step` into view |
| `editor/clear`   | notification | `{}`                                                                 | Removes both lights                                                                                                                                   |
| `context`        | notification | `{ canNext: boolean, canPrevious: boolean, isEditorShown: boolean }` | Enables Next/Previous, checks Toggle Editor                                                                                                           |
| `notify`         | notification | `{ level: "info" \| "warn", message: string }`                       | Shows it (info bar on the Chat window, or the status bar for info)                                                                                    |
| `openExternal`   | notification | `{ url: string }`                                                    | Opens an `http`/`https` URL in the default browser; refuses any other scheme                                                                          |
| `offer`          | request      | `{ message: string, action: string }`                                | Shows it as an info bar with one button, `action`; true once that is pressed, false once the bar is closed                                            |
| `secrets/get`    | request      | `{ name: string }`                                                   | The stored value or null (DPAPI, current user, under `%LOCALAPPDATA%\CodeWalkthrough\secrets`)                                                        |
| `secrets/store`  | request      | `{ name: string, value: string }`                                    | null                                                                                                                                                  |
| `secrets/delete` | request      | `{ name: string }`                                                   | null                                                                                                                                                  |

`Span`: `{ startLine: number, endLine: number }`.

## What stays in the host

- Settings: `%APPDATA%\CodeWalkthrough\settings.json`, the same keys as VS Code's `codeWalkthrough.*` without the
  prefix (`agent`, `narration.voice`, ...). The host watches it and republishes on change. The extension's
  **Open Settings** opens that file in the editor (creating `{}` first).
- Workspace state (recents): `%LOCALAPPDATA%\CodeWalkthrough\state\<sha256(root) first 16 hex>.json`.
- The editor presenter: the host keeps the step and does the line math (`spanOf`), reading the file's
  line count itself, and sends `editor/show` with final spans.
- Reliance: references come back empty (no language service), hashes are `crypto` over the file, changes are
  `fs.watch` on each file.
