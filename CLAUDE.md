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

- `shared/` and `vscode/`: `pnpm check:shared`, `pnpm check:vscode` (tsc, vitest, svelte-check), `pnpm build:vscode`
- `pnpm lint` (`avi12-lint`: oxlint, oxfmt, stylelint and ESLint for the Svelte files; the shared setup is `avi12/lint-config` v0.4.14, so fix the code, never the rules); `pnpm lint:fix` applies the fixers
- Imports use `@/` from the repository root (`@/shared/src/model.ts`, `@/vscode/src/x.ts`), never `../`; the Chrome extension under `intellij/extension` uses WXT's own `@/` for its `src`
- Exemptions live in config with a reason, never as a disable comment
- Type assertions are banned (`typescript/consistent-type-assertions`); the only exemptions are `shared/src/brand.ts` (`brand` and `brandOptional`, the one place a plain string or number becomes a brand) and `shared/src/trust.ts` (`trusted`, a host-built payload whose envelope alone is validated) and `vscode/test/support.ts` (fakes of VS Code's `ExtensionContext` and `WebviewView`); everything else uses guards, schemas, `satisfies` or typed helpers
- Naming (`.oxlintrc.json`, `naming/convention`): `allowedNames` hold names an outside format spells (the Anthropic and OpenAI request fields, PADE session records, Gemini CLI tool names, Gemini Live function arguments, the `default_BardChatUi` window property, the `Narration` class `common.js` hands out); `fileOverrides` cover `shared/src/node/pade/bridge-protocol.ts` (its keys are the wire reasons), `shared/src/agent/api/anthropic-transport.test.ts` (its keys are the Effort values) and `vscode/test/vscode-mock.ts` (a fake of the VS Code API)
- Stylelint: `custom-property-pattern` also accepts `--vscode-*` (VS Code spells its theme variables in camelCase) and `.stylelintrc.json` repeats `ignoreFiles`, which stylelint does not inherit through `extends`, so Gradle's `intellij/build` reports stay unlinted
- Positional parameters (`house/positional-parameters`): 2+ parameters take one destructured object; the one exemption is `vscode/test/vscode-mock.ts`, a fake of the VS Code API whose `Uri.joinPath`, `TextEditor.reveal`, `setDecorations` and `select` must keep the real API's positional signatures so the extension code under test calls them unchanged
- `intellij/`: see its CLAUDE.md
