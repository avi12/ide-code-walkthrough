import { defineCommand } from "intellij-svelte/entrypoints";

import { walkthrough } from "@/jetbrains/entrypoints/shared/walkthrough.ts";

export default defineCommand({
  id: "CodeWalkthrough.NextStep",
  title: "__MSG_jb_action_next__",
  description: "__MSG_jb_action_next_description__",
  menus: ["walkthrough"],
  shortcut: "Ctrl+Alt+Shift+CloseBracket",
  run: () => walkthrough.current.next()
});
