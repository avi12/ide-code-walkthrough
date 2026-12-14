import { defineConfig } from "intellij-svelte/entrypoints";

import { sharedAliases } from "./scripts/aliases.ts";

const config = defineConfig({
  // The plugin's assets (icons, the diagram renderer) are written before the host is generated, and the shared sources the plugin imports are watched
  prebuild: "bun scripts/build-web.ts",
  watch: ["../shared", "../vscode"],
  // `@/` is the repository root here, as in the shared sources this plugin imports, not the plugin's own folder
  vite: {
    resolve: {
      // A `.svelte` file is no file of the `tsconfig`, so its `paths` do not apply: the shared entries are named here too
      alias: {
        ...sharedAliases(),
        "@": ".."
      }
    }
  },
  // The catalogs the VS Code extension reads too: a message reference in what the manifest shows, `translate` in the code
  i18n: {
    defaultLocale: "en",
    dir: "../shared/src/i18n/_locales",
    bundle: "messages.WalkthroughBundle"
  },
  manifest: {
    id: "dev.avi.walkthrough",
    name: "Code Walkthrough",
    vendor: {
      name: "Avi",
      url: "https://github.com/avi12"
    },
    description:
      "Ask your coding agent how something in the project works and get a guided walkthrough of the code, read aloud, with a card under the lines it explains",
    version: "0.0.1"
  },
  actionGroups: [
    {
      id: "walkthrough",
      text: "__MSG_jb_title__"
    }
  ]
});

export default config;

declare module "intellij-svelte/entrypoints" {
  interface Register {
    config: typeof config;
  }
}
