# Third-party notices

Code Walkthrough is licensed under [GPL-3.0-only](LICENSE). It ships the third-party code and assets below, all under
licenses compatible with GPL-3.0. Each keeps its own license and copyright; the full texts come with each package
(`node_modules/<package>/LICENSE`) and each crate (`cargo` downloads them with the source).

## Bundled into the plugins

| Component                                                             | License                | Used for                          |
| --------------------------------------------------------------------- | ---------------------- | --------------------------------- |
| [Svelte](https://github.com/sveltejs/svelte)                          | MIT                    | The UI                            |
| [Zod](https://github.com/colinhacks/zod)                              | MIT                    | Checking every boundary           |
| [marked](https://github.com/markedjs/marked)                          | MIT                    | Rendering the agent's Markdown    |
| [@webext-core/messaging](https://github.com/aklinker1/webext-core)    | MIT                    | Typed messages                    |
| [mpg123-decoder](https://github.com/eshaz/wasm-audio-decoders)        | MIT                    | Decoding narration audio          |
| [mpg123](https://www.mpg123.de), inside mpg123-decoder as WebAssembly | LGPL-2.1               | The same                          |
| [@vscode/codicons](https://github.com/microsoft/vscode-codicons)      | CC-BY-4.0 (icons), MIT | Icons in the VS Code extension    |
| [intellij-svelte](https://github.com/avi12/intellij-svelte)           | Apache-2.0             | The JetBrains plugin's framework  |
| [vscode-svelte](https://github.com/avi12/vscode-svelte)               | Apache-2.0             | The VS Code extension's framework |

The icons by Microsoft in `@vscode/codicons` are © Microsoft Corporation, licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## Native helpers (Rust)

The diagram renderer (`shared/native`), speech to text (`shared/speech`) and Copilot sign-in (`shared/msal`) are built
from crates whose licenses `cargo deny check` limits to: Apache-2.0 (with or without the LLVM exception), MIT,
BSD-2-Clause, BSD-3-Clause, ISC, Zlib, Unicode-3.0, CC0-1.0, MPL-2.0, BSL-1.0 and CDLA-Permissive-2.0. The main ones:
[mermaid-rs-renderer](https://crates.io/crates/mermaid-rs-renderer), [candle](https://github.com/huggingface/candle)
(Apache-2.0 or MIT), [cpal](https://github.com/RustAudio/cpal) (Apache-2.0), [tokenizers](https://github.com/huggingface/tokenizers)
(Apache-2.0), [rustls](https://github.com/rustls/rustls) (Apache-2.0, ISC or MIT) and [serde](https://serde.rs)
(Apache-2.0 or MIT)

## Downloaded or used at run time, not shipped

- **Whisper small** ([openai/whisper-small](https://huggingface.co/openai/whisper-small), Apache-2.0; its 8-bit
  conversion [oxide-lab/whisper-small-GGUF](https://huggingface.co/oxide-lab/whisper-small-GGUF)): downloaded on first
  use, on Linux only, at pinned revisions checked by SHA-256
- **msalruntime.dll** (Microsoft): Microsoft's sign-in library, loaded from the copy Git for Windows installs; Code
  Walkthrough does not ship it
- **Microsoft Edge's Read Aloud voices**, **Google Gemini's voices** and **Claude's voices**: synthesized by the online service of the voice's
  company while you listen; no voice data and no key is shipped. See [Narration](README.md#narration)
- **Coding agents** (Claude Code, Codex, GitHub Copilot, OpenCode and other ACP agents): run from your own install,
  under their own terms
