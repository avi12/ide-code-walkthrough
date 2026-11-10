// Stub harness: `index.html?view=chat|step&theme=dark|light|hc&state=default|busy|empty`. Screenshots only; not shipped.
import { busyView, chatMessages, chatView, emptyView, narrationMessage, stepMessage } from "./fixtures.ts";
import { applyTheme, themeFromQuery } from "./themes.ts";

const query = new URLSearchParams(location.search);
applyTheme(themeFromQuery(query.get("theme")));

const view = query.get("view") === "step" ? "step" : "chat";
await (view === "step" ? import("../step/main.ts") : import("../chat/main.ts"));

const states = { default: chatView, busy: busyView, empty: emptyView };
const state = query.get("state");
const chatState = state === "busy" || state === "empty" ? states[state] : states.default;
const message = view === "step" ? stepMessage : chatMessages(chatState);
window.postMessage(message, "*");
if (view === "step") {
  window.postMessage(narrationMessage, "*");
}

const openMenu = Number(query.get("open"));
if (query.has("open")) {
  setTimeout(() => document.querySelectorAll<HTMLElement>("[popover]")[openMenu]?.showPopover(), 300);
}
