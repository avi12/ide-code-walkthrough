# Code Walkthrough

A JetBrains IDE plugin: a chat tool window that asks an installed coding-agent CLI how something in the project works and shows the answer as a step-by-step walkthrough beside the code, read aloud by an Edge voice. See `CLAUDE.md` for the layout, the rules and the checks.

## Setup

You need [Bun](https://bun.sh) and [rustup](https://rustup.rs) (Cargo builds the native helpers). The JetBrains plugin also needs a JDK 21, and either WebStorm or IntelliJ IDEA installed. The two UI frameworks are linked from sibling checkouts, so register them once:

```
cd ../intellij-svelte && bun link
cd ../vscode-svelte && bun link
cd ../ide-code-walkthrough && bun install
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
bun run build:renderer                                   # native helpers (diagram renderer, speech-to-text, Copilot sign-in)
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
