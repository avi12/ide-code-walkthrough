import { fileURLToPath } from "node:url";

/** The repository root, where the shared sources and the `@/` imports of the reused files resolve from. */
export function repositoryPath(relative: string) {
  return fileURLToPath(new URL(`../../${relative}`, import.meta.url));
}

/**
 * Where each `@ide-code-walkthrough/shared` entry this plugin imports lives; `tsconfig.json` `paths` repeats this for
 * the type checker. A bundler takes the first name an import starts with, so an entry comes after the ones inside it.
 */
const SHARED_ENTRIES = {
  // A folder: its files are imported one by one (`shared/page/<file>.ts`) rather than through an index
  "@ide-code-walkthrough/shared/page": "shared/src/page",
  "@ide-code-walkthrough/shared/node": "shared/src/node/index.ts",
  "@ide-code-walkthrough/shared/protocol": "shared/src/protocol/index.ts",
  "@ide-code-walkthrough/shared/i18n": "shared/src/i18n/index.ts",
  "@ide-code-walkthrough/shared/audio": "shared/src/audio/index.ts",
  "@ide-code-walkthrough/shared/settings": "shared/src/settings/index.ts",
  "@ide-code-walkthrough/shared/session": "shared/src/session/index.ts",
  "@ide-code-walkthrough/shared/reliance": "shared/src/reliance/index.ts",
  "@ide-code-walkthrough/shared/chat": "shared/src/chat/index.ts",
  "@ide-code-walkthrough/shared/editor": "shared/src/editor/index.ts",
  "@ide-code-walkthrough/shared/host/recents": "shared/src/host/recents/index.ts",
  "@ide-code-walkthrough/shared/host/secrets": "shared/src/host/secrets/index.ts",
  "@ide-code-walkthrough/shared/host/webview": "shared/src/host/webview/index.ts",
  "@ide-code-walkthrough/shared/host": "shared/src/host/index.ts",
  "@ide-code-walkthrough/shared/testing": "shared/src/testing/index.ts",
  "@ide-code-walkthrough/shared": "shared/src/index.ts"
};

/** Aliases (a bundler's `alias` option) for the shared entries. */
export function sharedAliases() {
  return Object.fromEntries(Object.entries(SHARED_ENTRIES).map(([name, file]) => [name, repositoryPath(file)]));
}
