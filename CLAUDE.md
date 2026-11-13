# ide-code-walkthrough

Ask a coding agent how something in a project works and see the answer as a step-by-step walkthrough beside the
code, with narration. One repo, one folder per host:

- `intellij/` the JetBrains plugin (Kotlin, Gradle) and the Chrome extension its Gemini voice engine pairs with;
  see `intellij/CLAUDE.md` for its Kotlin rules, checks and installer
- `vscode/` the VS Code extension (TypeScript, Svelte webviews)
- `shared/` TypeScript used by the VS Code side: the walkthrough model, parser, prompt, tool loop and the
  JSON schemas that every boundary is checked against

# Rules for all of it

- Strong types: ids, names from a closed vocabulary and bounded numbers are branded types or unions, never a bare
  `string`/`number` across a module boundary; results that can fail are discriminated unions
- JSON schemas for every request and response; the schema files are the single source of truth
- SSOT/DRY: before writing a type, constant or helper, look in `shared/` (and the Kotlin `model/`) first
- `main` branch, digestible commits, one logical change each

# Checks

- `shared/` and `vscode/`: `pnpm check:shared`, `pnpm check:vscode` (tsc, oxlint, vitest, svelte-check), `pnpm build:vscode`
- `intellij/`: see its CLAUDE.md
