# Code Walkthrough for VS Code

Ask a coding agent how something in your project works. The answer opens as a step-by-step walkthrough: the editor jumps to each step's lines and lights them, an explanation panel sits beside the code, and an Edge Read Aloud voice can narrate each step, lighting the lines of the sentence being spoken.

This is the VS Code port of the JetBrains plugin in `../intellij`. The walkthrough model, parser, prompt, agents and narration client are shared with it through `../shared`.

## Use it

1. Open a folder, then the **Code Walkthrough** icon in the activity bar.
2. Press **Ask for a walkthrough** (or Ctrl+Alt+Shift+W). A conversation opens beside the code with its input focused; Ctrl+Enter sends, and follow-ups go in its reply box. The side bar lists your chats, their questions and each answer's steps.
3. Move with **Next Step** and **Previous Step** (view title bar, or the step panel), reply under a step to ask about it, and press play for narration.

Menus carry every action. Keys, as in the JetBrains plugin: Ctrl+Alt+Shift+W asks (with code selected, the prompt starts as a question about it), Ctrl+Alt+Shift+] and Ctrl+Alt+Shift+[ move between steps. **Code Walkthrough: Choose Narration Voice** picks the Read Aloud voice by language, then by name (type to search); **Show Step Explanation** brings the step panel back after you close it.

## Agents

`codeWalkthrough.agent` picks the agent: `auto` takes the first installed CLI (Claude Code, Codex, opencode, Copilot CLI); the API agents (Anthropic, OpenAI, Gemini, Meta, xAI, Mistral, DeepSeek, Groq, OpenRouter, Ollama, LM Studio, any OpenAI-compatible server) run only when named, because they send code out. Per-agent model, effort and server address live in `codeWalkthrough.models`, `.efforts` and `.baseUrls`.

API keys are never settings. **Set an API Key...** keeps one in VS Code's secret storage; the provider's environment variable (for example `ANTHROPIC_API_KEY`) wins over it. **Clear an API Key...** removes it.

Finished chats are kept per workspace in Recent Chats. In VS Code everything is native: the chat is a tree with the answers as Markdown previews, the question an input box, and each step a comment thread below its lines.

## Not ported

- **Microsoft Copilot** (the Windows-only web service) is skipped.
- **PADE reply link** (finding and replying into the PADE session the window was opened from): the detection reads Windows processes and PADE's data folders, and is not ported yet.
- The Windows account (MSAL) sign-in fallback for narration.

## Build

```
bun install                                   # from the repository root
bun run --filter code-walkthrough-vscode build     # out/extension.cjs + out/pages
bun run --filter code-walkthrough-vscode package   # .vsix
```

Checks: `tsc --noEmit`, `oxlint --deny-warnings utils components webview`, `vitest run`. To try it, open this folder in VS Code and press F5 (after a build).

## Develop with hot swap

The extension runs under [vscode-svelte](../../vscode-svelte), linked with `bun link` (run `bun link` once in that checkout; `package.json` names it `link:vscode-svelte`):

1. Install the packaged `.vsix` once, run `bun run install:dev` here, then reload the window once
2. `bun run dev` serves the chat page

Saving a host module swaps that module and the modules that import it, then starts the extension again, with no window reload; the open chat keeps its page. A page edit is Svelte's own hot update. The host and the chat page are `entrypoints/chat/index.ts` and `main.ts`, for development and the release build alike; the `vscode-svelte` output channel logs each swap. Installing the `.vsix` again ends the development setup.

## Layout

- `utils/session/` the snapshot, the store, the agent conversation and `WalkthroughSession`, the one service everything meets through
- `utils/settings/` typed accessors over `codeWalkthrough.*` configuration
- `utils/secrets/` API keys in `SecretStorage`
- `utils/editor/` step navigation and line decorations (`line-math.ts` is the pure part)
- `utils/native/` the chat tree, the answer documents and the step's comment thread; `utils/webview/` the message router
- `utils/tools/` the read-only project tools over `workspace.fs`, confined to the workspace folder
- `utils/host/` the composition root: `WalkthroughHost` wires everything and answers the pages
- `utils/page/` and `components/` what the pages share; `public/` the microphone worklet, shipped as it is
- `webview/` the Svelte pages that Visual Studio and JetBrains show; `../shared` the shared code

Any Agent Client Protocol (ACP) agent works too. List it in `~/.jetbrains/acp.json`, the file JetBrains' AI Assistant reads, so one entry serves both IDEs (for example the Gemini CLI, which is no longer built in): `{ "agent_servers": { "gemini": { "command": "gemini", "args": ["--experimental-acp"], "env": {} } } }`. Each entry whose command is installed shows in the chat's agent picker under its name (no model or effort setting), is never chosen by `auto`, and is read-only: it may read project files, never write or run commands. The file is re-read when the picker refreshes; a sign-in the agent asks for is done with the agent's own tool.
