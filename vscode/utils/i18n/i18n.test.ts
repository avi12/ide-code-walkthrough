import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { MANIFEST_LOCALES, manifestBundle, manifestBundleFile } from "@ide-code-walkthrough/shared/i18n";
import { describe, expect, it } from "vitest";

import { filesUnder } from "@/shared/src/i18n/test-support.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

function read(file: string) {
  return readFileSync(file, "utf8");
}

describe("manifest", () => {
  it.each(MANIFEST_LOCALES)("package.nls for %s is what the catalog generates", locale => {
    const file = path.join(ROOT, manifestBundleFile(locale));
    expect(JSON.parse(read(file))).toEqual(manifestBundle(locale));
  });

  it("names only keys the bundles have, and uses every manifest key", () => {
    const manifest = read(path.join(ROOT, "package.json"));
    const referenced = [...manifest.matchAll(/"%([A-Za-z0-9_]+)%"/gu)].map(match => match[1] ?? "");
    const keys = Object.keys(manifestBundle("en"));
    expect(referenced.filter(key => !keys.includes(key))).toEqual([]);
    expect(keys.filter(key => !referenced.includes(key))).toEqual([]);
  });
});

/**
 * Where a user-visible literal in a template is allowed, with the reason: glyphs and entities a locale does not
 * translate.
 */
const LITERAL_EXEMPTIONS: readonly {
  readonly pattern: RegExp;
  readonly reason: string;
}[] = [
  {
    pattern: /^(&#x[0-9A-Fa-f]+;|\s)+$/u,
    reason: "a glyph entity (chevron, reload arrow) is a symbol, not words"
  }
];

function templateOf(source: string) {
  return source
    .replace(/<script[\s\S]*?<\/script>/gu, "")
    .replace(/<style[\s\S]*?<\/style>/gu, "")
    .replace(/<!--[\s\S]*?-->/gu, "");
}

function literalsIn(source: string) {
  const template = templateOf(source);
  const textNodes = [...template.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</gu)].map(match => match[1]?.trim() ?? "");
  const attributes = [
    ...template.matchAll(/\s(?:title|placeholder|alt|label|aria-label)="([^"{}]*[A-Za-z][^"{}]*)"/gu)
  ].map(match => match[1] ?? "");
  return [...textNodes, ...attributes].filter(
    text => text !== "" && !LITERAL_EXEMPTIONS.some(({ pattern }) => pattern.test(text))
  );
}

describe("components", () => {
  const svelte = [
    ...filesUnder({
      directory: path.join(ROOT, "webview"),
      extension: /\.svelte$/u
    }),
    ...filesUnder({
      directory: path.join(ROOT, "components"),
      extension: /\.svelte$/u
    })
  ];

  it.each(svelte.map(file => path.relative(ROOT, file)))("%s has no hard-coded user-visible text", file => {
    expect(literalsIn(read(path.join(ROOT, file)))).toEqual([]);
  });

  it("uses logical CSS properties, so a right-to-left page mirrors", () => {
    const css = [
      ...svelte,
      ...filesUnder({
        directory: path.join(ROOT, "assets"),
        extension: /\.css$/u
      })
    ];
    const physical = css.flatMap(file =>
      [
        ...read(file).matchAll(
          /^\s*(?:margin|padding|border)-(?:left|right)(?:-[a-z]+)?:|text-align:\s*(?:left|right)/gmu
        )
      ].map(match => `${path.relative(ROOT, file)}: ${match[0].trim()}`)
    );
    expect(physical).toEqual([]);
  });

  it("sets the page's dir from the locale", () => {
    expect(read(path.join(ROOT, "utils/page/locale.ts"))).toContain("document.documentElement.dir");
  });
});
