import { defineCommand } from "intellij-svelte/entrypoints";

import { walkthrough } from "@/jetbrains/entrypoints/shared/walkthrough.ts";

export default defineCommand({
  id: "CodeWalkthrough.Ask",
  title: "__MSG_jb_action_ask__",
  description: "__MSG_jb_action_ask_description__",
  menus: ["walkthrough"],
  shortcut: "Ctrl+Alt+Shift+W",
  run: () => walkthrough.current.ask()
});
