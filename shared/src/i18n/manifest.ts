import { CATALOGS } from "./catalogs.ts";
import { expandMessage } from "./get-message.ts";
import { DEFAULT_LOCALE, LOCALES } from "./locale.ts";
import type { SupportedLocale } from "./locale.ts";

/** The prefix of the catalog keys a host's manifest names (`%manifest_...%` in `package.json`). */
export const MANIFEST_KEY_PREFIX = "manifest_";

/** The flat `package.nls[.locale].json` of a locale: every manifest key with its message. */
export function manifestBundle(locale: SupportedLocale) {
  return Object.fromEntries(
    Object.entries(CATALOGS[locale])
      .filter(([key]) => key.startsWith(MANIFEST_KEY_PREFIX))
      .map(([key, entry]) => [
        key,
        expandMessage({
          entry,
          substitutions: []
        })
      ])
  );
}

/** The file name of a locale's bundle: `package.nls.json` for the default, `package.nls.he.json` for Hebrew. */
export function manifestBundleFile(locale: SupportedLocale) {
  return locale === DEFAULT_LOCALE ? "package.nls.json" : `package.nls.${locale}.json`;
}

export const MANIFEST_LOCALES = LOCALES;
