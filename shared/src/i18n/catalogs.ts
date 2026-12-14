import { z } from "zod";

import english from "./_locales/en/messages.json" with { type: "json" };
import french from "./_locales/fr/messages.json" with { type: "json" };
import hebrew from "./_locales/he/messages.json" with { type: "json" };
import type { SupportedLocale } from "./locale.ts";

const placeholderEntrySchema = z
  .object({
    content: z.string(),
    example: z.string().optional()
  })
  .readonly();

/** One entry of a `messages.json`, as `chrome.i18n` reads it. */
const catalogEntrySchema = z
  .object({
    message: z.string(),
    description: z.string().optional(),
    placeholders: z.record(z.string(), placeholderEntrySchema).readonly().optional()
  })
  .readonly();
export type CatalogEntry = z.infer<typeof catalogEntrySchema>;

const catalogSchema = z.record(z.string(), catalogEntrySchema).readonly();
export type Catalog = z.infer<typeof catalogSchema>;

/** A JSON module as a hot swap hands it over. */
const catalogModuleSchema = z.object({ default: catalogSchema });

/** A key of the default catalog `_locales/en/messages.json`, the one source of the key set. */
export type MessageKey = keyof typeof english;

export const CATALOGS: Readonly<Record<SupportedLocale, Catalog>> = {
  en: english,
  he: hebrew,
  fr: french
};

const loaded = [english, french, hebrew];
const reloadedListeners = new Set<() => void>();

/** Calls `listener` after the catalogs changed under a development server, which swaps their text in place. */
export function onCatalogsReloaded(listener: () => void) {
  reloadedListeners.add(listener);
  return () => reloadedListeners.delete(listener);
}

/** Swaps a catalog's messages without replacing the object, which the modules that read it hold. */
function replaceInPlace({ target, next }: { target: Catalog; next: Catalog }) {
  const names: Record<string, CatalogEntry> = target;
  for (const name of Object.keys(names)) {
    delete names[name];
  }

  Object.assign(names, next);
}

// A catalog edit is taken here, so it neither runs the whole program again nor shows a starting page in between
// The dependencies are written out: the server reads the accepted files from the call itself
import.meta.hot?.accept(
  ["./_locales/en/messages.json", "./_locales/fr/messages.json", "./_locales/he/messages.json"],
  modules => {
    for (const [index, target] of loaded.entries()) {
      const next = catalogModuleSchema.safeParse(modules[index]);
      if (next.success) {
        replaceInPlace({
          target,
          next: next.data.default
        });
      }
    }

    for (const listener of reloadedListeners) {
      listener();
    }
  }
);
