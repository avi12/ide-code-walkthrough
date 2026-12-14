import { onCatalogsReloaded } from "./catalogs.ts";
import type { MessageKey } from "./catalogs.ts";
import { createI18n } from "./get-message.ts";
import type { I18n, PluralBase, Substitutions } from "./get-message.ts";
import { DEFAULT_LOCALE, directionOf, resolveLocale } from "./locale.ts";

let current: I18n = createI18n({ locale: DEFAULT_LOCALE });
let currentLocale: string = DEFAULT_LOCALE;

/** Sets the locale of the host or page this module runs in, from the IDE's locale; call it once before the first `translate`. */
export function setLocale(ideLocale: string | undefined) {
  currentLocale = resolveLocale(ideLocale);
  current = createI18n({ locale: currentLocale });
}

/** The locale `translate` speaks, a catalog locale. */
export function getLocale() {
  return currentLocale;
}

/** The `dir` of the pages in this locale. */
export function getDirection() {
  return directionOf(currentLocale);
}

let trackRead: () => void = noRead;

function noRead() {}

/**
 * Lets a UI framework re-run what read a text when the catalogs change under a development server: `track` is called
 * on every read, and `changed` when the catalogs were swapped.
 *
 * @returns A function that stops following.
 */
export function followCatalogs({ track, changed }: { track: () => void; changed: () => void }) {
  trackRead = track;
  const stop = onCatalogsReloaded(changed);
  return () => {
    trackRead = noRead;
    stop();
  };
}

/** The message of `name` in the current locale, with the substitutions in. */
export function translate(name: MessageKey, substitutions?: Substitutions) {
  trackRead();
  return current.getMessage(name, substitutions);
}

/** The plural form of `name` for `count` in the current locale. */
export function translatePlural({ name, count }: { name: PluralBase; count: number }) {
  return current.getPluralMessage({
    name,
    count
  });
}
