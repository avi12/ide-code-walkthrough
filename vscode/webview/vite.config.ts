import { fileURLToPath } from "node:url";

// Read by `vscode-svelte`, which builds each `entrypoints/<page>/main.ts` into `out/pages`.
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

function here(relative: string) {
  return fileURLToPath(new URL(relative, import.meta.url));
}

export default defineConfig({
  plugins: [svelte()],
  resolve: {
    // The linked `vscode-svelte` components run on the page's own Svelte, in the harness too
    dedupe: ["svelte"],
    alias: {
      "@": here("../.."),
      "@ide-code-walkthrough/shared/narration": here("../../shared/src/narration/index.ts")
    }
  },
  build: {
    target: "es2023",
    sourcemap: false,
    // Fonts and images travel inside the stylesheet, as the page's policy expects
    assetsInlineLimit: () => true
  }
});
