import { copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Builds the extension host (esbuild, CommonJS for VS Code) and the two webview pages (vite, one IIFE each).
import { build as bundle } from "esbuild";
import { build as buildPage } from "vite";

const WEBVIEW_PAGES = ["chat"] as const;
function here(relative: string) {
  return fileURLToPath(new URL(relative, import.meta.url));
}

async function buildHost() {
  await bundle({
    entryPoints: [here("../src/extension.ts")],
    outfile: here("../out/extension.cjs"),
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    external: ["vscode"],
    sourcemap: true,
    minify: true,
    logLevel: "info"
  });
}

async function buildPages() {
  for (const page of WEBVIEW_PAGES) {
    await buildPage({
      configFile: here("../webview/vite.config.ts"),
      mode: page,
      logLevel: "warn"
    });
  }
}

/** The microphone processor is loaded into an AudioWorklet by URL, so it ships beside the bundles, not inside one. */
async function copyWorklet() {
  await copyFile(here("../webview/voice/mic-worklet.js"), here("../out/webview/mic-worklet.js"));
}

await buildHost();
await buildPages();
await copyWorklet();
