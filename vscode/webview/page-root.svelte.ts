import { followCatalogs, getDirection, setLocale } from "@ide-code-walkthrough/shared/i18n";

let edits = $state(0);

/**
 * Readies the page in the IDE's language, which the webview inherits as `navigator.language`, and has its texts follow
 * an edit of the catalogs under the development server.
 *
 * @returns The element the page's component goes in. The entry mounts it itself: an edit runs whatever mounts anew, and a
 *   helper that did would take the page away with nobody to call it again.
 * @example
 *   mount(App, { target: pageRoot() });
 */
export function pageRoot() {
  const target = document.getElementById("app");
  if (!target) {
    throw new Error("The page has no #app element");
  }

  setLocale(navigator.language);
  followCatalogs({
    track: () => edits,
    changed() {
      edits += 1;
    }
  });
  document.documentElement.lang = navigator.language;
  document.documentElement.dir = getDirection();
  return target;
}
