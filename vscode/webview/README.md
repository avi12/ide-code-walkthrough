# Webviews (Svelte 5 + TypeScript)

Two pages, one IIFE bundle each, built into `vscode/out/webview/`:

| Page                | Script    | Stylesheet |
| ------------------- | --------- | ---------- |
| Chat (sidebar view) | `chat.js` | `chat.css` |
| Step (editor panel) | `step.js` | `step.css` |

Build: `vite build -c webview/vite.config.ts --mode chat` and `--mode step` (run from `vscode/`).
Test: `vitest run -c webview/vitest.config.ts`. Check: `svelte-check --tsconfig ./webview/tsconfig.json`.

## What the host HTML needs

- A `<div id="app"></div>`, then `<link rel="stylesheet" href="{chat|step}.css">` and `<script nonce src="{chat|step}.js">`.
- `<body>` is left alone: VS Code adds `vscode-light|dark|high-contrast` itself and the pages read only `--vscode-*` variables.
- CSP: `img-src data:; media-src blob: data:; style-src {cspSource} 'unsafe-inline'` (Mermaid writes inline `<style>`
  into its SVG; the narration audio plays from a blob URL); `script-src 'nonce-...'` is enough, the bundle is one file.
- Both pages post `{ type: "ready" }` once mounted: answer it with the first `state` (chat) or `step` (step) message.

## Protocol

`@ide-code-walkthrough/shared/protocol`: `WebviewMessage` (page to host), `ChatHostMessage` and `StepHostMessage`
(host to page), `parseWebviewMessage` for the host's `onDidReceiveMessage`, `postMessage`/`onMessage` for either side.
JSON Schemas: `shared/resources/schemas/{webview-message,chat-view,step-view}.schema.json`.

`harness/` is a stub page for screenshots (`vite webview`, then `/harness/index.html?view=chat|step&theme=dark|light|hc`);
it is not part of any bundle.
