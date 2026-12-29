# Contributing to Code Walkthrough

## Set up

[`README.md`](README.md) lists what you need and how to run the dev servers. In short: [Bun](https://bun.sh),
[rustup](https://rustup.rs), and a JDK 21 for the JetBrains plugin; `bun install` brings the two UI frameworks
([`intellij-svelte`](https://github.com/avi12/intellij-svelte) and [`vscode-svelte`](https://github.com/avi12/vscode-svelte))
from npm.

Use Bun only. `bun.lock` is the one lockfile

## Develop locally

One command per plugin, from the repository root. Each runs the framework's own dev server, which builds the plugin,
installs it and hot swaps every change into the running IDE, so nothing needs reopening:

| Command                         | Opens                                                    |
| ------------------------------- | -------------------------------------------------------- |
| `bun run dev:vscode`            | your VS Code                                             |
| `bun run dev:vscode:sandbox`    | a sandbox VS Code, apart from your own                   |
| `bun run dev:jetbrains`         | your WebStorm or IntelliJ IDEA (start it before the IDE) |
| `bun run dev:jetbrains:sandbox` | a sandbox WebStorm or IntelliJ IDEA, apart from your own |

Each first prints which copy of the UI frameworks it runs on. To try unreleased framework changes, check
`intellij-svelte` and `vscode-svelte` out beside this repository and switch:

- `bun run dev:local-frameworks`: the plugins run on those checkouts (`package.json` and `bun.lock` stay unchanged)
- `bun run dev:npm-frameworks`: back to the npm releases in `bun.lock`

The Visual Studio extension has no dev server yet

## Before you send a change

| Command                   | What it checks                                      |
| ------------------------- | --------------------------------------------------- |
| `bun run check:shared`    | Types and tests of `shared/`                        |
| `bun run check:vscode`    | Types, Svelte diagnostics and tests of `vscode/`    |
| `bun run check:jetbrains` | Types, Svelte diagnostics and tests of `jetbrains/` |
| `bun run build:vscode`    | The VS Code extension builds                        |
| `bun run lint`            | Formatting and lint rules; `bun run lint:fix` fixes |

A change to a Rust crate (`shared/native`, `shared/pcm`, `shared/playback`, `shared/speech`) also passes
`cargo clippy --all-targets -- -D warnings`, `cargo fmt --check` and `cargo test` in that crate

## Rules

- **Nothing reloads.** The dev servers hot swap every change into the running IDE. If something cannot be applied
  live, that is a bug in the dev server, fixed in the framework, not worked around here
- **Framework first.** A fix or feature the UI needs goes into `intellij-svelte` or `vscode-svelte`; this repository
  keeps only what is its own
- **One path for both IDEs.** Logic both plugins need lives once in `shared/`
- **Fix the code, not the lint rule.** An exception goes in a config file, for one path, with its reason. No disable
  comments
- **Every user-visible string is translated**, through `translate(key)` and the message files in
  `shared/src/i18n/_locales/` ([`docs/i18n.md`](docs/i18n.md))
- A change in behavior comes with a test

[`CLAUDE.md`](CLAUDE.md) has the full coding rules

## Commits and pull requests

- Branch from `main`
- One logical change per commit, with a message that says what and why, such as
  `fix(vscode): keep the step card under the code`
- In the pull request, say what changed and how you checked it

## Reporting

Open an issue for a bug or an idea. For a security problem, follow [`SECURITY.md`](SECURITY.md) instead

Contributions are licensed under [GPL-3.0](LICENSE)
