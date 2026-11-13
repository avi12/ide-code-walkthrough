// Stub harness: `index.html?view=chat&theme=dark|light|hc&state=default|busy|empty`. Screenshots only; not shipped.
import { busyView, chatMessages, chatView, emptyView, narrationMessage, stepMessage } from "./fixtures.ts";
import { applyTheme, themeFromQuery } from "./themes.ts";

const query = new URLSearchParams(location.search);
applyTheme(themeFromQuery(query.get("theme")));

await import("@/vscode/webview/chat/main.ts");

const states = {
  default: chatView,
  busy: busyView,
  empty: emptyView
};
const state = query.get("state");
const chatState = state === "busy" || state === "empty" ? states[state] : states.default;
window.postMessage(chatMessages(chatState), "*");
window.postMessage(stepMessage, "*");
window.postMessage(narrationMessage, "*");

const MENU_OPEN_DELAY_MS = 300;
const openMenu = Number(query.get("open"));
if (query.has("open")) {
  setTimeout(() => document.querySelectorAll<HTMLElement>("[popover]")[openMenu]?.showPopover(), MENU_OPEN_DELAY_MS);
}
