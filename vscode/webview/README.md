# Webviews (Svelte 5 + TypeScript)

Two pages, one IIFE bundle each, built into `vscode/out/pages/`. VS Code shows the chat (its step card is native) and
Visual Studio shows both; JetBrains draws its own:

| Page | Script    | Stylesheet |
| ---- | --------- | ---------- |
| Chat | `chat.js` | `chat.css` |
| Step | `step.js` | `step.css` |

Build: `bun run build` in `vscode/` (`vscode-svelte` builds each `entrypoints/<page>/main.ts` with `webview/vite.config.ts`).
Test: `vitest run`. Check: `svelte-check --tsconfig ./webview/tsconfig.json`.

## What the host HTML needs

- A `<div id="app"></div>`, then `<link rel="stylesheet" href="{chat|step}.css">` and `<script nonce src="{chat|step}.js">`.
- `<body>` is left alone: VS Code adds `vscode-light|dark|high-contrast` itself and the pages read only `--vscode-*` variables.
- CSP: `img-src data:; media-src 'none'; style-src {cspSource} 'unsafe-inline'` (Mermaid writes inline `<style>`
  into its SVG; the narration audio is played by the extension host, so the page may load none); `script-src 'nonce-...'` is enough, the bundle is one file.
- Both pages post `{ type: "ready" }` once mounted: answer it with the first `state` (chat) or `step` (step) message.

## Protocol

`@ide-code-walkthrough/shared/protocol`: message names and `ProtocolMap`s in the `@webext-core/messaging` pattern. A page
uses `sendMessage(name, data)` and `onMessage(name, listener)` (`vscode/utils/page/host.ts`); the host reads what
arrives with `parseWebviewMessage`. Every payload is checked by the zod schema of its name (`schemas.ts`).
The view types are read from the zod schemas in `shared/src/protocol/messaging/views.ts`.

`harness/` is a stub page for screenshots (`vite webview`, then `/harness/index.html?view=chat|step&theme=dark|light|hc`);
it is not part of any bundle.
