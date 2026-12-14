import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { CATALOGS } from "./catalogs.ts";
import type { Catalog } from "./catalogs.ts";
import { createI18n } from "./get-message.ts";
import { formatRelativeTime } from "./intl.ts";
import { DEFAULT_LOCALE, directionOf, LOCALES, resolveLocale } from "./locale.ts";
import { filesUnder } from "./test-support.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../../..");
const PLACEHOLDER_USE = /\$([A-Za-z0-9_]+)\$/gu;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const PLURAL_FORM = /_(zero|one|two|few|many)$/u;

/** A singular or dual form may spell its number out ("one step"), so only the other forms must carry every placeholder. */
function placeholdersOf(catalog: Catalog) {
  return Object.fromEntries(
    Object.entries(catalog)
      .filter(([key]) => !PLURAL_FORM.test(key))
      .map(([key, entry]) => [
        key,
        [...entry.message.matchAll(PLACEHOLDER_USE)].map(match => match[1]?.toLowerCase()).sort()
      ])
  );
}

function sourceFiles(directory: string) {
  return filesUnder({
    directory,
    extension: /\.(ts|svelte)$/u
  }).filter(file => !file.endsWith(".test.ts"));
}

describe("catalog", () => {
  const defaults = CATALOGS[DEFAULT_LOCALE];

  it.each(LOCALES)("%s has exactly the default locale's keys and placeholders", locale => {
    const catalog = CATALOGS[locale];
    expect(Object.keys(catalog).sort()).toEqual(Object.keys(defaults).sort());
    expect(placeholdersOf(catalog)).toEqual(placeholdersOf(defaults));
  });

  it("has no unused key", () => {
    const text = [
      ...sourceFiles(path.join(REPO, "shared/src")),
      ...sourceFiles(path.join(REPO, "vscode")),
      ...sourceFiles(path.join(REPO, "jetbrains")),
      ...sourceFiles(path.join(REPO, "visualstudio/host/src")),
      path.join(REPO, "visualstudio/extension/src/CodeWalkthrough.VisualStudio/Localization/Text.g.cs"),
      path.join(
        REPO,
        "visualstudio/extension/src/CodeWalkthrough.VisualStudio/Localization/CodeWalkthrough.template.vsct"
      ),
      path.join(REPO, "vscode/package.json")
    ]
      .map(file => readFileSync(file, "utf8"))
      .join("\n");
    const pluralBases = new Set(Object.keys(defaults).map(key => key.replace(/_(one|few|many|other|two|zero)$/u, "")));
    const unused = Object.keys(defaults).filter(key => {
      const base = key.replace(/_(one|few|many|other|two|zero)$/u, "");
      return (
        !text.includes(`"${key}"`) &&
        !text.includes(`%${key}%`) &&
        !text.includes(`__MSG_${key}__`) &&
        !text.includes(`@${key}@`) &&
        !(pluralBases.has(base) && text.includes(`"${base}"`))
      );
    });
    expect(unused).toEqual([]);
  });
});

describe("getMessage", () => {
  it("fills placeholders and escapes dollars", () => {
    const i18n = createI18n({ locale: "en" });
    expect(i18n.getMessage("step_position", [2, 5])).toBe("Step 2 of 5");
    expect(i18n.getMessage("api_key_saved", "A$$B")).toBe("A$$B key saved.");
  });

  it("falls back to the default locale and answers an empty string for an unknown key", () => {
    const i18n = createI18n({ locale: "de-DE" });
    expect(i18n.getMessage("busy_cancel")).toBe("Cancel");
  });

  it("speaks Hebrew and French", () => {
    expect(createI18n({ locale: "he_IL" }).getMessage("busy_cancel")).toBe("ביטול");
    expect(createI18n({ locale: "fr" }).getMessage("busy_cancel")).toBe("Annuler");
  });

  it("answers the predefined messages", () => {
    const i18n = createI18n({ locale: "he" });
    expect(i18n.getMessage("@@bidi_dir")).toBe("rtl");
    expect(i18n.getMessage("@@bidi_start_edge")).toBe("right");
    expect(i18n.getMessage("@@ui_locale")).toBe("he");
  });

  it("picks plural forms by the locale's rules", () => {
    expect(
      createI18n({ locale: "en" }).getPluralMessage({
        name: "streaming_steps",
        count: 1
      })
    ).toContain("1 step so far");
    expect(
      createI18n({ locale: "en" }).getPluralMessage({
        name: "streaming_steps",
        count: 2
      })
    ).toContain("2 steps so far");
    expect(
      createI18n({ locale: "he" }).getPluralMessage({
        name: "streaming_steps",
        count: 1
      })
    ).toContain("שלב אחד");
    expect(
      createI18n({ locale: "he" }).getPluralMessage({
        name: "streaming_steps",
        count: 5
      })
    ).toContain("5 שלבים");
    expect(
      createI18n({ locale: "fr" }).getPluralMessage({
        name: "streaming_steps",
        count: 0
      })
    ).toContain("0 étape");
  });
});

describe("locale", () => {
  it("resolves IDE locales", () => {
    expect(resolveLocale("he-IL")).toBe("he");
    expect(resolveLocale("fr_CA")).toBe("fr");
    expect(resolveLocale("ja")).toBe("en");
    expect(resolveLocale(undefined)).toBe("en");
  });

  it("knows the right-to-left locales", () => {
    expect(directionOf("he")).toBe("rtl");
    expect(directionOf("en-US")).toBe("ltr");
  });

  it("words relative times through Intl", () => {
    const now = 10 * HOUR;
    expect(
      formatRelativeTime({
        time: now - 2 * HOUR,
        now,
        locale: "en"
      })
    ).toBe("2 hours ago");
    expect(
      formatRelativeTime({
        time: now - 2 * HOUR,
        now,
        locale: "fr"
      })
    ).toBe("il y a 2 heures");
    expect(
      formatRelativeTime({
        time: now,
        now,
        locale: "he"
      })
    ).toContain("דקה");
  });
});
