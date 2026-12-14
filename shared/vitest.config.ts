import { fileURLToPath } from "node:url";

import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // The step session and the answers are Svelte runes in `.svelte.ts` files
  plugins: [svelte()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("..", import.meta.url))
    }
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node"
  }
});
