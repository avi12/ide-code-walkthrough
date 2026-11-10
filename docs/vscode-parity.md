# VS Code parity with the JetBrains plugin

Scope: everything except the PADE link, Gemini Live (API key), the Gemini subscription bridge and Microsoft Copilot.
Paths are under `intellij/src/main/` (Kotlin, `K`) and `vscode/` or `shared/` (TypeScript, `TS`).
Status: **same** = already matched, **fixed** = gap closed in this pass, **by design** = differs on purpose.

| Feature | Kotlin | TypeScript | Status |
| --- | --- | --- | --- |
| Chat panel: header, empty state, turns, markdown | `resources/web/chat.html`, `chat.js` | `vscode/webview/chat/*.svelte` | same |
| Streaming: prose formatted, walkthrough JSON hidden, "Writing the walkthrough: n steps" | `chat.js` `renderStreaming` | `webview/lib/text.ts`, `chat/BusyPanel.svelte` | same |
| Busy progress line, spinner, Cancel button | `chat.js` `renderBusy` | `chat/BusyPanel.svelte` | same |
| Model picker (Auto, per-agent groups, icons, default entry) | `chat.js` `renderModel` | `chat/ModelPicker.svelte`, `pickers.ts` | same |
| Effort picker (bars icon, highest first, Default effort) | `chat.js` `renderEffort` | `chat/EffortPicker.svelte` | same |
| Recents: open, delete one, delete all, empty state, relative time | `chat.js` `renderRecents` | `chat/RecentsMenu.svelte`, `recents/recents-store.ts` | same |
| New chat and Recents icon buttons with tooltips | `chat.html` | `chat/Header.svelte` (native `title`) | same |
| Step list grouped by area chips, current step marked | `chat.js` `buildWalkthrough` | `chat/WalkthroughCard.svelte`, `lib/AreaChip.svelte` | same |
| Step navigation bar, disabled at the ends | `chat.js` `renderNavBar` | `chat/StepNav.svelte` | same |
| Editor: open file, light the step's lines, scroll to it | `ui/StepPresenter.kt`, `StepEmbed.kt` | `src/editor/step-presenter.ts` | same (panel beside the editor instead of an inlay: the editor API has no embedded page) |
| Per-sentence code highlight while narrating | `StepEmbed.focusLines` | `StepPresenter.focusSentence` | same |
| Sentence highlight scrolls the lines into view | `StepEmbed.focusLines` (`MAKE_VISIBLE`) | `StepPresenter.focusSentence` | **fixed** (now reveals the lines) |
| Step page: title, location, area chip, explanation, diagram, reply box | `step.html`, `step.js` | `webview/step/*.svelte` | same |
| Play / pause, sentence back / forward, word highlight, subtitles | `common.js` `Narration` | `lib/narration.svelte.ts`, `step/Controls.svelte`, `Subtitles.svelte` | same |
| Autoplay when a step opens | `step.js` | `step/App.svelte` | same |
| Diagram animation (nodes pop in, lines flow), redraw on theme change | `common.css`, `common.js` | `lib/Diagram.svelte`, `mermaid-render.ts` | same |
| Tooltips | `PageTooltips.kt` (IDE balloon) | native `title` attributes | by design (webviews show native tooltips) |
| Theme adaptation (light, dark, high contrast) | `IdeTheme.kt` | `lib/theme.svelte.ts`, `--vscode-*` variables | same |
| Keyboard in pages: arrows step, Space plays, Esc blurs / cancels | `step.js` (Esc) | `chat/App.svelte`, `step/App.svelte` | same (superset) |
| Cancel | `WalkthroughSession.cancel` | `walkthrough-session.ts` | same |
| Reset / New chat (chat stays in Recents) | `WalkthroughSession.reset` | `walkthrough-session.ts` | same |
| Errors: no folder, no agent, agent failed, step file missing | `AgentConversation.kt`, `Notifier.kt` | `agent-conversation.ts`, `step-presenter.ts` | same |
| Settings: agent, per-agent model and effort, API base URLs | `Settings.kt`, `SettingsConfigurable.kt` | `package.json` configuration, `settings-model.ts` | same |
| Settings: narration on, autoplay, rate | `SettingsConfigurable.narrationGroup` | `narration.enabled`, `.autoPlay`, `.rate` (number box) | same |
| Narration voice picker: language, then name, searchable | `VoicePicker.kt`, `VoiceCatalog.kt` | none (a plain text setting) | **fixed**: `Code Walkthrough: Choose Narration Voice` (`host/voice-command.ts`, `settings/voice-choice.ts`, `shared` `createVoiceCatalog`) |
| Windows-account (MSAL) Read Aloud fallback | `SettingsConfigurable`, `tts/TtsAuth.kt` | not ported (no known scope accepts an account token) | by design, documented in `shared/src/node/narration/service.ts` |
| Keyboard shortcuts: Ask, Next step, Previous step | `plugin.xml` actions | `package.json` had none | **fixed**: Ctrl+Alt+Shift+W, `]`, `[` (Cmd on macOS) |
| Next / Previous enabled only when there is a step to move to | `StepActions.kt` `update` | always enabled | **fixed**: `codeWalkthrough.canNext` / `canPrevious` context keys drive `enablement` and the keys' `when` |
| Ask opens the chat, focuses the prompt, prefilled from a selection | `AskAction.kt`, `AskPrefill.kt` | an input box, no prefill | **fixed**: `editor/ask-prefill.ts`, `focusPrompt` to the chat (held for a page still loading) |
| Closing the step's editor keeps it closed until the walkthrough moves on | `StepPresenter.dismissed` | panel reopened on every update | **fixed**: dismissed step key in the host; `Show Step Explanation` command reopens it |
| Read-aloud with narration turned off | silent (button hidden) | silent | **fixed**: command now says narration is off |
| Mic button | `MicInput.kt` | `host.mic()` | same for voice typing; Gemini Live is out of scope |

Tests for the host glue: `vscode/test/extension.test.ts` (activation, commands, chat provider, message routing, settings
changes, voice picker, API keys) and `vscode/test/end-to-end.test.ts` (fake agent streaming a walkthrough to snapshot,
editor decorations and step view messages), over `vscode/test/vscode-mock.ts` (the `vscode` alias in `vitest.config.ts`).
