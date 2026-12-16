import { fileURLToPath } from "node:url";

import { normalizePath } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": normalizePath(fileURLToPath(new URL("..", import.meta.url))),
      vscode: normalizePath(fileURLToPath(new URL("./test/vscode-mock.ts", import.meta.url)))
    }
  },
  test: {
    include: ["utils/**/*.test.ts", "test/**/*.test.ts"],
    // The pages' tests run under `webview/vitest.config.ts`
    exclude: ["utils/page/**"],
    environment: "node",
    setupFiles: ["test/setup.ts"]
  }
});
