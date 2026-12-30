import { defineBackground } from "intellij-svelte/entrypoints";

import { walkthrough } from "@/jetbrains/entrypoints/shared/walkthrough.ts";

/** Starts the walkthrough with the project, so its shortcuts and its stale-code watching work before the chat is opened. */
export default defineBackground(async () => {
  await walkthrough.current.ready();
});
