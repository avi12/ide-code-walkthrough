import { fileURLToPath } from "node:url";

/** The repository root, where the shared sources and the `@/` imports of the reused files resolve from. */
export function repositoryPath(relative: string) {
  return fileURLToPath(new URL(`../../${relative}`, import.meta.url));
}

/** Where each `@ide-code-walkthrough/shared` entry lives; `tsconfig.json` `paths` repeats this for the type checker. */
export const SHARED_ENTRIES = {
  "@ide-code-walkthrough/shared/node": "shared/src/node/index.ts",
  "@ide-code-walkthrough/shared/protocol": "shared/src/protocol/index.ts",
  "@ide-code-walkthrough/shared/i18n": "shared/src/i18n/index.ts",
  "@ide-code-walkthrough/shared/audio": "shared/src/audio/index.ts",
  "@ide-code-walkthrough/shared/narration": "shared/src/narration/index.ts",
  "@ide-code-walkthrough/shared/settings": "shared/src/settings/index.ts",
  "@ide-code-walkthrough/shared/session": "shared/src/session/index.ts",
  "@ide-code-walkthrough/shared/reliance": "shared/src/reliance/index.ts",
  "@ide-code-walkthrough/shared/chat": "shared/src/chat/index.ts",
  "@ide-code-walkthrough/shared/editor": "shared/src/editor/index.ts",
  "@ide-code-walkthrough/shared/host": "shared/src/host/index.ts",
  "@ide-code-walkthrough/shared/host/audio": "shared/src/host/audio/index.ts",
  "@ide-code-walkthrough/shared/host/narration": "shared/src/host/narration/index.ts",
  "@ide-code-walkthrough/shared/host/pade": "shared/src/host/pade/index.ts",
  "@ide-code-walkthrough/shared/host/recents": "shared/src/host/recents/index.ts",
  "@ide-code-walkthrough/shared/host/secrets": "shared/src/host/secrets/index.ts",
  "@ide-code-walkthrough/shared/host/tools": "shared/src/host/tools/index.ts",
  "@ide-code-walkthrough/shared/host/views": "shared/src/host/views/index.ts",
  "@ide-code-walkthrough/shared/host/webview": "shared/src/host/webview/index.ts",
  "@ide-code-walkthrough/shared/testing": "shared/src/testing/index.ts",
  "@ide-code-walkthrough/shared": "shared/src/index.ts"
} as const;

/** The shared folder whose files are imported one by one (`shared/page/<file>.ts`) rather than through an index. */
export const SHARED_PAGE_NAME = "@ide-code-walkthrough/shared/page";

/** Where the page folder lives, from the repository root. */
export const SHARED_PAGE_PATH = "shared/src/page";

/** Aliases (a bundler's `alias` option) for the shared entries, the page folder as a prefix. */
export function sharedAliases() {
  return {
    [SHARED_PAGE_NAME]: repositoryPath(SHARED_PAGE_PATH),
    ...Object.fromEntries(Object.entries(SHARED_ENTRIES).map(([name, file]) => [name, repositoryPath(file)]))
  };
}
