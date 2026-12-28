# Code Walkthrough

<!-- Made from the root README.md by `bun run listing:pages`: edit that one -->

Ask a coding agent how something in your project works, and follow the answer as a step-by-step walkthrough beside the code, read aloud.

- Works with the agent you already have: Claude Code, Codex, GitHub Copilot, OpenCode and other ACP agents
- Each step highlights its lines in the editor, with an optional diagram, and is narrated
- Ask follow-up questions about any step; type or dictate them
- When the code behind a step changes, the walkthrough can rewrite the step
- English, Hebrew and French

## Quick start

1. Install a coding agent CLI (for example `npm i -g @anthropic-ai/claude-code`) and sign in to it
2. Open a project and the **Code Walkthrough** panel
3. Pick the agent in the model menu
4. Ask "How does the login flow work?"
5. Step through the answer with the arrows, or let it play

Ctrl+Alt+Shift+W asks from the editor, about the selected code when there is a selection; Ctrl+Alt+Shift+] and Ctrl+Alt+Shift+[ go to the next and the previous step.

## Narration

Steps are read aloud by the voice you pick in the settings:

- **Microsoft**: Edge's Read Aloud voices, over 300 in many languages, which Code Walkthrough reaches the way Edge does. One of these is the default
- **Google**: the 13 voices of Gemini's Listen button. Ten read any language, finding it out from the text; Polaris, Flare and Glow read English

The text of each step is sent to the company whose voice you picked, and to no other: Code Walkthrough never moves you from one company to the other, not even when a voice fails or a text is in another language. Google is asked for nothing until you pick one of its voices.

Both are unofficial uses of online services: Code Walkthrough is not affiliated with or endorsed by Microsoft or Google, each service's own terms apply, and either may change or stop working at any time. Narration can be turned off in the settings.

[What's new](https://github.com/avi12/ide-code-walkthrough/releases) · [Report a problem](https://github.com/avi12/ide-code-walkthrough/issues) · [Source code](https://github.com/avi12/ide-code-walkthrough)
