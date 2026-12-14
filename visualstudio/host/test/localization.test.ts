import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { CATALOGS, DEFAULT_LOCALE, LOCALES } from "@ide-code-walkthrough/shared/i18n";
import { describe, expect, it } from "vitest";

import {
  csharpName,
  extensionKeys,
  formatOf,
  generatedFiles,
  TEMPLATE_FILE,
  VSCT_FILE
} from "@/visualstudio/host/src/localization/render.ts";

const VISUAL_STUDIO = fileURLToPath(new URL("../..", import.meta.url));
const CSHARP_SOURCES = join(VISUAL_STUDIO, "extension/src");

describe("generated localization", () => {
  it("is what the catalog and the menu template make", () => {
    const template = readFileSync(join(VISUAL_STUDIO, TEMPLATE_FILE), "utf8");
    for (const { path, text } of generatedFiles(template)) {
      expect(readFileSync(join(VISUAL_STUDIO, path), "utf8"), `${path} is stale: bun run i18n:generate`).toBe(text);
    }
  });

  it("has every extension key in every language, with the same arguments", () => {
    for (const key of extensionKeys()) {
      const foundAll = LOCALES.map(locale =>
        formatOf({
          locale,
          key
        })
          .match(/\{\d\}/gu)
          ?.sort()
      );
      expect(
        foundAll.every(found => JSON.stringify(found) === JSON.stringify(foundAll[0])),
        key
      ).toBe(true);
    }
  });

  it("names every key once in C#", () => {
    const names = extensionKeys().map(csharpName);
    expect(new Set(names).size).toBe(names.length);
  });

  it("fills the menu from catalog keys that exist", () => {
    const template = readFileSync(join(VISUAL_STUDIO, TEMPLATE_FILE), "utf8");
    const keys = [...template.matchAll(/@([a-z0-9_]+)@/gu)].map(match => match[1] ?? "");
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(CATALOGS[DEFAULT_LOCALE][key], key).toBeDefined();
    }
  });

  it("gives the English vsct and a language pack to every other language", () => {
    const template = readFileSync(join(VISUAL_STUDIO, TEMPLATE_FILE), "utf8");
    const paths = generatedFiles(template).map(file => file.path);
    expect(paths).toContain(VSCT_FILE);
    expect(paths.filter(path => path.endsWith("Extension.vsixlangpack"))).toHaveLength(LOCALES.length - 1);
  });

  it("keeps the English wording of the manifest the one of the catalog", () => {
    const manifest = readFileSync(
      join(CSHARP_SOURCES, "CodeWalkthrough.VisualStudio/source.extension.vsixmanifest"),
      "utf8"
    );
    expect(manifest).toContain(`<DisplayName>${CATALOGS[DEFAULT_LOCALE].manifest_display_name?.message}</DisplayName>`);
    expect(manifest).toContain(CATALOGS[DEFAULT_LOCALE].manifest_description?.message);
  });

  it("has no literal text in the C# that shows something to the user", () => {
    const shown =
      /(?:Content|Title|Caption|Text|Header|Description|HelpText)\s*=\s*\$?"|(?:SetName|SetHelpText|ReportProblem|SetText)\(\s*[\w.]*,?\s*\$?"|new Notification\([^,]+,\s*\$?"/u;
    const offenders = csharpFiles(CSHARP_SOURCES)
      .filter(file => !file.includes("Localization"))
      .flatMap(file =>
        readFileSync(file, "utf8")
          .split(/\r?\n/u)
          .map((line, index) => ({
            file,
            line,
            number: index + 1
          }))
          .filter(
            ({ line }) => shown.test(line) && !line.includes("const string") && !line.trimStart().startsWith("//")
          )
          .map(({ file: name, number, line }) => `${name}:${number}: ${line.trim()}`)
      );
    expect(offenders).toEqual([]);
  });
});

const BUILD_OUTPUT = /(?:^|[\\/])(?:bin|obj)[\\/]/u;

function csharpFiles(folder: string) {
  return readdirSync(folder, { recursive: true })
    .map(String)
    .filter(name => name.endsWith(".cs") && !BUILD_OUTPUT.test(name))
    .map(name => join(folder, name));
}
