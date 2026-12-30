import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

import { repositoryPath, sharedAliases } from "./scripts/aliases.ts";

export default defineConfig({
  // The step session and the answers are Svelte runes in `.svelte.ts` files
  plugins: [svelte()],
  resolve: {
    alias: {
      ...sharedAliases(),
      "@": repositoryPath("")
    }
  },
  test: {
    include: ["src/**/*.test.ts", "test/**/*.test.ts"]
  }
});
