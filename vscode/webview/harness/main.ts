// Stub harness: `index.html?view=chat&theme=dark|light|hc&state=default|busy|empty`. Screenshots only; not shipped.
import { z } from "zod";

import {
  busyView,
  chatMessages,
  chatView,
  emptyView,
  narrationMessage,
  stepMessage
} from "@/vscode/webview/harness/fixtures.ts";
import { applyTheme, themeFromQuery } from "@/vscode/webview/harness/themes.ts";

const query = new URLSearchParams(location.search);
applyTheme(themeFromQuery(query.get("theme")));

await import("@/vscode/webview/chat/main.ts");

const states = {
  default: chatView,
  busy: busyView,
  empty: emptyView
};
const stateSchema = z.enum(["default", "busy", "empty"]).catch("default");
const chatState = states[stateSchema.parse(query.get("state"))];
window.postMessage(chatMessages(chatState), "*");
window.postMessage(stepMessage, "*");
window.postMessage(narrationMessage, "*");

const MENU_OPEN_DELAY_MS = 300;
const openMenu = Number(query.get("open"));
if (query.has("open")) {
  setTimeout(() => document.querySelectorAll<HTMLElement>("[popover]")[openMenu]?.showPopover(), MENU_OPEN_DELAY_MS);
}
