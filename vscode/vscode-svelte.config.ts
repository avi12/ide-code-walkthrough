// The setup read by vscode-svelte, which finds the host and the chat page in `entrypoints`
import { defineConfig } from "vscode-svelte/config";

// The port the chat page is served on while `dev` runs
const DEV_SERVER_PORT = 5198;

export default defineConfig({
  vite: {
    host: "host.vite.config.ts",
    pages: "webview/vite.config.ts"
  },
  dev: {
    server: {
      port: DEV_SERVER_PORT
    }
  },
  // `@/` is the repository root here, which the shared package imports by too
  rootAlias: false
});
