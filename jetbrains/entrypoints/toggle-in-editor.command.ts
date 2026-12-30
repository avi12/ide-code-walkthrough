import { defineCommand } from "intellij-svelte/entrypoints";

import { walkthrough } from "@/jetbrains/entrypoints/shared/walkthrough.ts";

export default defineCommand({
  id: "CodeWalkthrough.ToggleInEditor",
  title: "__MSG_jb_action_toggle_editor__",
  description: "__MSG_jb_action_toggle_editor_description__",
  menus: ["walkthrough"],
  shortcut: "Ctrl+Alt+Shift+E",
  isToggle: true,
  run: () => walkthrough.current.toggleEditor()
});
