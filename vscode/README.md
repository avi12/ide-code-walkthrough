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

Steps are read aloud by the voice you pick in the settings, on the speakers or headphones you pick there too (in VS Code, with `Choose Audio Output`):

- **Microsoft**: Edge's Read Aloud voices, over 300 in many languages, which Code Walkthrough reaches the way Edge does. One of these is the default
- **Google**: Gemini's voices, with no account: the list of them is read from Gemini's public page, kept on your computer and fetched again once a month. Google shows a few more voices only to somebody signed in; to get those too, sign in to Google from the settings (WebStorm) or the voice picker (VS Code). They stay on the list after you disconnect. Each reads any language, finding it out from the text. A voice Google doesn't describe is given one fixed sentence to say, once, to tell its accent by the sound
- **Anthropic**: the voices Claude's own apps offer, by language, once you sign in to Claude in the same place. Its list is kept and fetched again the same way
- **OpenAI**: ChatGPT's voices, once you sign in to ChatGPT the same way. ChatGPT has one voice for the whole account, so picking another one here sets it everywhere you use ChatGPT; Code Walkthrough changes nothing in your account until you pick one

The text of each step is sent to the company whose voice you picked, and to no other: Code Walkthrough never moves you from one company to the other, not even when a voice fails or a text is in another language. The one exception is a sign-in to Claude or ChatGPT that has expired: a Microsoft voice then reads instead, so the text goes to Microsoft until you sign in again, and a notice with a sign-in button tells you so. Google, Claude and ChatGPT are asked for nothing until you sign in to them. Nothing signs you in by itself: it is always a button you press. A browser opens only for the sign-in itself; everything after it is a plain HTTPS request. The sign-in window closes by itself once you have signed in; in Chrome that can take up to ten seconds, in the others about one. The sign-ins are kept sealed in `.ide-code-walkthrough` in your home folder, with a key only you can get: sealed to your account on Windows, in your login keychain on macOS, and on Linux in your desktop's keyring if the `secret-tool` program is installed, or else in a file only your account can read. Where you signed in you see whose account it is, by their full name and picture (never the e-mail address), and can switch to another account or disconnect it. The name is kept sealed with the sign-in and goes with it; ChatGPT's and Google's pictures are loaded from the server that keeps them (Google's own; for ChatGPT often Auth0, Google or Gravatar) while that account is shown, with nothing of your sign-in, and Claude has none, so your initials stand there. Claude gives the name only during a sign-in, so one made with an older version shows it from the next sign-in on.

All four are unofficial uses of online services, which their terms may not allow: Code Walkthrough is not affiliated with or endorsed by Microsoft, Google, Anthropic or OpenAI, each service's own terms apply, and any of them may change or stop working at any time. Narration can be turned off in the settings.

[What's new](https://github.com/avi12/ide-code-walkthrough/releases) · [Report a problem](https://github.com/avi12/ide-code-walkthrough/issues) · [Source code](https://github.com/avi12/ide-code-walkthrough)
