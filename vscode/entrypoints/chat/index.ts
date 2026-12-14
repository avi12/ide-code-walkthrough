import { defineBackground } from "vscode-svelte/entrypoints";

import { activate, deactivate } from "@/vscode/utils/extension.ts";

export default defineBackground({
  main: activate,
  onStop: deactivate
});
