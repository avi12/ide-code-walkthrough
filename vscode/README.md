# Code Walkthrough for VS Code

Ask a coding agent how something in your project works. The answer opens as a step-by-step walkthrough: the editor jumps to each step's lines and lights them, an explanation panel sits beside the code, and an Edge Read Aloud voice can narrate each step, lighting the lines of the sentence being spoken.

This is the VS Code port of the JetBrains plugin in `../intellij`. The walkthrough model, parser, prompt, agents and narration client are shared with it through `../shared`.

## Use it

1. Open a folder, then the **Code Walkthrough** icon in the activity bar.
2. Type a question, or run **Code Walkthrough: Ask for a Walkthrough...** from the command palette.
3. Move with **Next Step** and **Previous Step** (view title bar, or the step panel), reply under a step to ask about it, and press play for narration.

Menus carry every action; none has a default keybinding. Bind the `codeWalkthrough.*` commands yourself if you want shortcuts.

## Agents

`codeWalkthrough.agent` picks the agent: `auto` takes the first installed CLI (Claude Code, Codex, opencode, Copilot CLI, Gemini CLI); the API agents (Anthropic, OpenAI, Gemini, Meta, xAI, Mistral, DeepSeek, Groq, OpenRouter, Ollama, LM Studio, any OpenAI-compatible server) run only when named, because they send code out. Per-agent model, effort and server address live in `codeWalkthrough.models`, `.efforts` and `.baseUrls`.

API keys are never settings. **Set an API Key...** keeps one in VS Code's secret storage; the provider's environment variable (for example `ANTHROPIC_API_KEY`) wins over it. **Clear an API Key...** removes it.

Finished chats are kept per workspace in the chat's recents menu.

## Not ported

- **Microsoft Copilot** (the Windows-only web service) is skipped.
- **Gemini Live voice** and its Chrome extension bridge: the mic button only focuses the chat box so system dictation (Win+H) can type into it.
- **PADE reply link** (finding and replying into the PADE session the window was opened from): the detection reads Windows processes and PADE's data folders, and is not ported yet.
- The Windows account (MSAL) sign-in fallback for narration.

## Build

```
pnpm install                  # from the repository root
pnpm --filter code-walkthrough-vscode build     # out/extension.cjs + out/webview
pnpm --filter code-walkthrough-vscode package   # .vsix
```

Checks: `tsc --noEmit`, `oxlint --deny-warnings src webview`, `vitest run`. To try it, open this folder in VS Code and press F5 (after a build).

## Layout

- `src/session/` the snapshot, the store, the agent conversation and `WalkthroughSession`, the one service everything meets through
- `src/settings/` typed accessors over `codeWalkthrough.*` configuration
- `src/secrets/` API keys in `SecretStorage`
- `src/editor/` step navigation and line decorations (`line-math.ts` is the pure part)
- `src/webview/` the chat view provider, the step panel, the page shell (CSP and nonce) and the message router
- `src/tools/` the read-only project tools over `workspace.fs`, confined to the workspace folder
- `src/host/` the composition root: `WalkthroughHost` wires everything and answers the pages
- `webview/` the Svelte pages; `../shared` the shared code
