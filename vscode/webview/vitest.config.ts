import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("../..", import.meta.url))
    }
  },
  test: {
    include: ["webview/**/*.test.ts", "utils/page/**/*.test.ts"],
    environment: "node"
  }
});
