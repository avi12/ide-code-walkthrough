import { getDirection, setLocale } from "@ide-code-walkthrough/shared/i18n";
import { type Component, mount } from "svelte";

/** Shows a page in its `#app`, in the IDE's language: the webview inherits that as `navigator.language`. */
export function mountPage(page: Component) {
  const target = document.getElementById("app");
  if (!target) {
    throw new Error("The page has no #app element");
  }

  setLocale(navigator.language);
  document.documentElement.lang = navigator.language;
  document.documentElement.dir = getDirection();
  mount(page, { target });
}
