import { defineCommand } from "intellij-svelte/entrypoints";

import { walkthrough } from "@/jetbrains/entrypoints/shared/walkthrough.ts";

export default defineCommand({
  id: "CodeWalkthrough.PreviousStep",
  title: "__MSG_jb_action_previous__",
  description: "__MSG_jb_action_previous_description__",
  menus: ["walkthrough"],
  shortcut: "Ctrl+Alt+Shift+OpenBracket",
  run: () => walkthrough.current.previous()
});
