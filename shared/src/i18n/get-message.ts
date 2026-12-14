import { z } from "zod";

import { createGuard } from "@/shared/src/guard.ts";

import { CATALOGS } from "./catalogs.ts";
import type { CatalogEntry, MessageKey } from "./catalogs.ts";
import { DEFAULT_LOCALE, directionOf, resolveLocale } from "./locale.ts";

const MAX_POSITIONAL = 9;
const ESCAPED_DOLLAR = "\u0000";
const NAMED = /\$([A-Za-z0-9_@]+)\$/gu;
const POSITIONAL = /\$([1-9])/gu;

export type Substitutions = string | number | readonly (string | number)[];

const PREDEFINED_NAMES = [
  "@@ui_locale",
  "@@bidi_dir",
  "@@bidi_reversed_dir",
  "@@bidi_start_edge",
  "@@bidi_end_edge",
  "@@extension_id"
] as const;

const predefinedMessageSchema = z.enum(PREDEFINED_NAMES);
export type PredefinedMessage = z.infer<typeof predefinedMessageSchema>;

/** The base name of a message that comes in plural forms: a `name_other` key exists for it. */
export type PluralBase = MessageKey extends infer Key ? (Key extends `${infer Base}_other` ? Base : never) : never;

const isPredefined = createGuard(predefinedMessageSchema);

function toList(substitutions: Substitutions | undefined) {
  if (substitutions === undefined) {
    return [];
  }

  const list = typeof substitutions === "object" ? [...substitutions] : [substitutions];
  return list.slice(0, MAX_POSITIONAL).map(String);
}

/**
 * Expands one message as `chrome.i18n.getMessage` does: `$name$` takes the placeholder's `content`, `$1`..`$9`
 * take the substitutions, `$$` is a dollar sign.
 */
export function expandMessage({ entry, substitutions }: { entry: CatalogEntry; substitutions: readonly string[] }) {
  const named = Object.fromEntries(
    Object.entries(entry.placeholders ?? {}).map(([name, { content }]) => [name.toLowerCase(), content])
  );
  return entry.message
    .replaceAll("$$", ESCAPED_DOLLAR)
    .replace(NAMED, (whole, name: string) => named[name.toLowerCase()] ?? whole)
    .replace(POSITIONAL, (_, index: string) => substitutions[Number(index) - 1] ?? "")
    .replaceAll(ESCAPED_DOLLAR, "$");
}

/** The entry of `name` in the locale, or in the default locale when the locale has none. */
function lookup({ locale, name }: { locale: string; name: string }) {
  return CATALOGS[resolveLocale(locale)][name] ?? CATALOGS[DEFAULT_LOCALE][name];
}

export interface I18n {
  /** The text of a message with its substitutions in; "" for a key no catalog has. */
  getMessage(name: MessageKey | PredefinedMessage, substitutions?: Substitutions): string;
  /** The plural form of `name` for `count`: `name_one`, `name_few`... falling back to `name_other`. */
  getPluralMessage(options: { name: PluralBase; count: number }): string;
  getUILanguage(): string;
}

/** The `chrome.i18n`-shaped reader of the catalog for one UI locale. */
export function createI18n({ locale, extensionId = "" }: { locale: string; extensionId?: string }) {
  const direction = directionOf(locale);
  const isRtl = direction === "rtl";
  const predefined: Readonly<Record<PredefinedMessage, string>> = {
    "@@ui_locale": locale,
    "@@bidi_dir": direction,
    "@@bidi_reversed_dir": isRtl ? "ltr" : "rtl",
    "@@bidi_start_edge": isRtl ? "right" : "left",
    "@@bidi_end_edge": isRtl ? "left" : "right",
    "@@extension_id": extensionId
  };

  function read({ name, substitutions }: { name: string; substitutions?: Substitutions | undefined }) {
    if (isPredefined(name)) {
      return predefined[name];
    }

    const entry = lookup({
      locale,
      name
    });
    return entry === undefined
      ? ""
      : expandMessage({
          entry,
          substitutions: toList(substitutions)
        });
  }

  return {
    getMessage: (name, substitutions?) =>
      read({
        name,
        substitutions
      }),
    getPluralMessage({ name, count }) {
      const category = new Intl.PluralRules(locale).select(count);
      const hasForm =
        lookup({
          locale,
          name: `${name}_${category}`
        }) !== undefined;
      return read({
        name: `${name}_${hasForm ? category : "other"}`,
        substitutions: count
      });
    },
    getUILanguage: () => locale
  } satisfies I18n;
}
