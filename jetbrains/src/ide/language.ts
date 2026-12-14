import { followCatalogs, setLocale } from "@ide-code-walkthrough/shared/i18n";
import { i18n } from "intellij-svelte/i18n";
import { createSubscriber } from "svelte/reactivity";

let isFollowing = false;
function ignore() {}

let update: () => void = ignore;
// A text a component read is read again when the development server swaps the catalogs, so no edit of a word runs the
// whole app again
const subscribe = createSubscriber(next => {
  update = next;
  return () => {
    update = ignore;
  };
});

/**
 * Makes the plugin's words follow the IDE's language: the shared catalog speaks what `i18n.getUILanguage()` says, now
 * and whenever the host reports another one. Calling it again is harmless.
 */
export function followIdeLanguage() {
  setLocale(i18n.getUILanguage());

  if (isFollowing) {
    return;
  }

  isFollowing = true;
  followCatalogs({
    track: subscribe,
    changed: () => update()
  });
  i18n.onLanguageChanged(language => setLocale(language));
}
