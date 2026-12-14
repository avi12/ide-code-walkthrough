import { getDirection, setLocale } from "@ide-code-walkthrough/shared/i18n";

/** Follows the IDE's language: the webview inherits it as `navigator.language`; sets the page's `lang` and `dir`. */
export function applyPageLocale() {
  setLocale(navigator.language);
  document.documentElement.lang = navigator.language;
  document.documentElement.dir = getDirection();
}
