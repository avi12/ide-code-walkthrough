# Code Walkthrough

[![release](https://img.shields.io/github/v/release/avi12/ide-code-walkthrough?logo=github)](https://github.com/avi12/ide-code-walkthrough/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/avi12/ide-code-walkthrough/ci.yml?branch=main&logo=github&label=CI)](https://github.com/avi12/ide-code-walkthrough/actions/workflows/ci.yml)
[![license](https://img.shields.io/github/license/avi12/ide-code-walkthrough)](LICENSE)

<!-- store:start -->

Ask a coding agent how something in your project works, and follow the answer as a step-by-step walkthrough beside the code, read aloud.

- Works with the agent you already have: Claude Code, Codex, GitHub Copilot, OpenCode and other ACP agents
- Each step highlights its lines in the editor, with an optional diagram, and is narrated
- Ask follow-up questions about any step; type or dictate them
- When the code behind a step changes, the walkthrough can rewrite the step
- English, Hebrew and French

<!-- store:end -->

For JetBrains IDEs (WebStorm, IntelliJ IDEA and the rest), VS Code and Visual Studio.

## Install

No store release yet. Download the latest build from the [CI artifacts](https://github.com/avi12/ide-code-walkthrough/actions/workflows/ci.yml) on `main`, or [build it yourself](#build), then:

- **JetBrains:** Settings → Plugins → ⚙ → Install Plugin from Disk, pick the `.zip`
- **VS Code:** `code --install-extension code-walkthrough-vscode-0.0.1.vsix`

<!-- store:start -->

## Quick start

1. Install a coding agent CLI (for example `npm i -g @anthropic-ai/claude-code`) and sign in to it
2. Open a project and the **Code Walkthrough** panel
3. Pick the agent in the model menu
4. Ask "How does the login flow work?"
5. Step through the answer with the arrows, or let it play

Ctrl+Alt+Shift+W asks from the editor, about the selected code when there is a selection; Ctrl+Alt+Shift+] and Ctrl+Alt+Shift+[ go to the next and the previous step.

## Narration

Steps are read aloud by the voice you pick in the settings, on the speakers or headphones you pick there too (in VS Code, with `Choose Audio Output`):

- **Microsoft**: Edge's Read Aloud voices, over 300 in many languages, which Code Walkthrough reaches the way Edge does. One of these is the default
- **Google**: Gemini's voices, with no account: the list of them is read from Gemini's public page, kept on your computer and fetched again once a month. Google shows a few more voices only to somebody signed in; to get those too, sign in to Google from the settings (WebStorm) or the voice picker (VS Code). They stay on the list after you disconnect. Each reads any language, finding it out from the text. A voice Google doesn't describe is given one fixed sentence to say, once, to tell its accent by the sound
- **Anthropic**: the voices Claude's own apps offer, by language, once you sign in to Claude in the same place. Its list is kept and fetched again the same way
- **OpenAI**: ChatGPT's voices, once you sign in to ChatGPT the same way. ChatGPT has one voice for the whole account, so picking another one here sets it everywhere you use ChatGPT; Code Walkthrough changes nothing in your account until you pick one

The text of each step is sent to the company whose voice you picked, and to no other: Code Walkthrough never moves you from one company to the other, not even when a voice fails or a text is in another language. The one exception is a sign-in to Claude or ChatGPT that has expired: a Microsoft voice then reads instead, so the text goes to Microsoft until you sign in again, and a notice with a sign-in button tells you so. Google, Claude and ChatGPT are asked for nothing until you sign in to them. Nothing signs you in by itself: it is always a button you press. A browser opens only for the sign-in itself; everything after it is a plain HTTPS request. The sign-in window closes by itself once you have signed in; in Chrome that can take up to ten seconds, in the others about one. The sign-ins are kept sealed in `.ide-code-walkthrough` in your home folder, with a key only you can get: sealed to your account on Windows, in your login keychain on macOS, and on Linux in your desktop's keyring if the `secret-tool` program is installed, or else in a file only your account can read. Where you signed in you see whose account it is, by their full name and picture (never the e-mail address), and can switch to another account or disconnect it. The name is kept sealed with the sign-in and goes with it; ChatGPT's and Google's pictures are loaded from the server that keeps them (Google's own; for ChatGPT often Auth0, Google or Gravatar) while that account is shown, with nothing of your sign-in, and Claude has none, so your initials stand there. Claude gives the name only during a sign-in, so one made with an older version shows it from the next sign-in on.

All four are unofficial uses of online services, which their terms may not allow: Code Walkthrough is not affiliated with or endorsed by Microsoft, Google, Anthropic or OpenAI, each service's own terms apply, and any of them may change or stop working at any time. Narration can be turned off in the settings.

<!-- store:end -->

## Development

See [`CLAUDE.md`](CLAUDE.md) for the layout, the rules and the checks, and [`CONTRIBUTING.md`](CONTRIBUTING.md) for how to send a change.

### Setup

You need [Bun](https://bun.sh) and [rustup](https://rustup.rs) (Cargo builds the native helpers). The JetBrains plugin also needs a JDK 21, and either WebStorm or IntelliJ IDEA installed. Then install the dependencies, the two UI frameworks ([`intellij-svelte`](https://www.npmjs.com/package/intellij-svelte) and [`vscode-svelte`](https://www.npmjs.com/package/vscode-svelte)) included:

```
bun install
```

## Dev servers

Each dev server installs into your real IDE and hot swaps every change (Svelte, TypeScript, Kotlin host, assets) into it while it runs, so nothing needs reopening.

```
cd jetbrains && bun run dev            # WebStorm / IntelliJ IDEA
cd jetbrains && bun run dev:sandbox    # the same, in a sandbox IDE instead of yours
cd vscode && bun run dev               # VS Code
```

- The IDE is found for you (newest WebStorm, then IntelliJ IDEA); pin one with `INTELLIJ_SVELTE_IDE_HOME`, and point `JAVA_HOME` at a JDK 21
- Start the JetBrains dev server before opening the IDE the first time, so the IDE loads the plugin at start; it is never restarted for you
- Both build the native helpers first (`bun run build:renderer`), for the machine they run on
- While a dev server runs, don't install a packaged build over it

## Build

```
bun run build:renderer                                   # native helpers (diagram renderer, clip player, speech-to-text)
bun run --filter code-walkthrough-jetbrains package      # JetBrains plugin (.zip)
bun run --filter code-walkthrough-vscode package         # VS Code extension (.vsix)
```

Install the JetBrains `.zip` from Settings → Plugins → ⚙ → Install Plugin from Disk (with the IDE closed, or restart it after), and the `.vsix` with `code --install-extension <file> --force`. A build carries the native helpers of the machine that built it, so build on each OS you ship for.

Checks before a build: `bun run check:shared`, `bun run check:vscode`, `bun run check:jetbrains`, `bun run build:vscode` and `bun run lint`. [`CONTRIBUTING.md`](CONTRIBUTING.md) has the rest.

## Mic button

The chat's mic button types what you say into the chat box. On Windows it opens the system's voice typing (Win+H) and on macOS the system's Dictation (macOS asks once to let the IDE control the computer). Linux has neither, so there it uses our own offline speech-to-text: press the mic, speak, and press it again (or pause). It runs Whisper on your machine (the `speech-to-text` helper) and downloads its model (about 260 MB) once, the first time. **Settings | Tools | Code Walkthrough | Mic button** turns the button off.

## Languages

English, Hebrew (right to left) and French, following the IDE's language; how the catalog works and how to add wording: [docs/i18n.md](docs/i18n.md)

## License

[GPL-3.0](LICENSE)
