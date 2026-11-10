import { defineConfig } from "wxt";

export default defineConfig({
  srcDir: "src",
  outDir: process.env.WXT_OUT_DIR ?? ".output",
  manifest: {
    name: "Code Walkthrough: Gemini Live",
    description: "Hosts Gemini Live for the Code Walkthrough JetBrains plugin, on your own Gemini subscription",
    permissions: ["storage", "debugger"],
    host_permissions: ["http://127.0.0.1/*", "https://gemini.google.com/*"]
  }
});
