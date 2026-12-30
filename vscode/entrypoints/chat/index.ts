import { defineBackground } from "vscode-svelte/entrypoints";

import { activate } from "@/vscode/utils/extension.ts";

export default defineBackground({
  main: context => activate({ context })
});
