import { fileURLToPath } from "node:url";

// One IIFE bundle per page: `vite build -c webview/vite.config.ts --mode chat`.
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

const WEBVIEW_NAMES = ["chat"] as const;
type WebviewName = (typeof WEBVIEW_NAMES)[number];

function isWebviewName(value: string): value is WebviewName {
  return WEBVIEW_NAMES.some(name => name === value);
}
function here(relative: string) {
  return fileURLToPath(new URL(relative, import.meta.url));
}

export default defineConfig(({ mode }) => {
  const name: WebviewName = isWebviewName(mode) ? mode : "chat";
  return {
    root: here("."),
    plugins: [svelte()],
    resolve: {
      alias: {
        "@": here("../.."),
        "@ide-code-walkthrough/shared/narration": here("../../shared/src/narration/index.ts"),
        "@ide-code-walkthrough/shared/voice/audio": here("../../shared/src/voice/audio.ts")
      }
    },
    define: {
      "process.env.NODE_ENV": JSON.stringify("production")
    },
    build: {
      outDir: here("../out/webview"),
      emptyOutDir: false,
      target: "es2023",
      sourcemap: false,
      cssCodeSplit: false,
      lib: {
        entry: here(`./${name}/main.ts`),
        formats: ["iife"],
        name: `walkthrough_${name}`,
        fileName: () => `${name}.js`,
        cssFileName: name
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true
        }
      }
    }
  };
});
