import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["webview/**/*.test.ts"], environment: "node" }
});
