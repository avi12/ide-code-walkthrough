import { svelte } from "@sveltejs/vite-plugin-svelte";
import { normalizePath } from "vite";
import { defineConfig } from "vitest/config";

import { repositoryPath, SHARED_PAGE_NAME, SHARED_PAGE_PATH, sharedAliases } from "./scripts/aliases.ts";

export default defineConfig({
  // The step session and the answers are Svelte runes in `.svelte.ts` files
  plugins: [svelte()],
  resolve: {
    alias: [
      {
        find: new RegExp(`^${SHARED_PAGE_NAME}/(.*)$`),
        replacement: `${normalizePath(repositoryPath(SHARED_PAGE_PATH))}/$1`
      },
      {
        find: /^@\/(.*)$/,
        replacement: `${normalizePath(repositoryPath(""))}/$1`
      },
      ...Object.entries(sharedAliases())
        .filter(([find]) => find !== SHARED_PAGE_NAME)
        .map(([find, replacement]) => ({
          find: new RegExp(`^${find}$`),
          replacement: normalizePath(replacement)
        }))
    ]
  },
  test: {
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    environment: "node"
  }
});
