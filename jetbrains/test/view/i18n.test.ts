import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { CATALOGS } from "@ide-code-walkthrough/shared/i18n";
import { describe, expect, it } from "vitest";

import { repositoryPath } from "@/jetbrains/scripts/aliases.ts";

const ENTRYPOINTS = repositoryPath("jetbrains/entrypoints");
const MESSAGE_REFERENCE = /__MSG_([\w@]+)__/gu;
const WORD = /[A-Za-z]{2,}/u;

function filesUnder({ directory, extension }: { directory: string; extension: RegExp }) {
  return readdirSync(directory, { recursive: true })
    .map(entry => path.join(directory, String(entry)))
    .filter(file => extension.test(file));
}

function templateOf(source: string) {
  return source.replaceAll(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gu, "");
}

function literalsIn(source: string) {
  const template = templateOf(source);
  const textNodes = [...template.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</gu)].map(match => match[1]?.trim() ?? "");
  const attributes = [...template.matchAll(/\s(?:title|placeholder|label|tooltip|name|description)="([^"{}]*)"/gu)].map(
    match => match[1] ?? ""
  );
  return [...textNodes, ...attributes].filter(text => WORD.test(text));
}

describe("the JetBrains plugin's words", () => {
  const svelte = filesUnder({
    directory: ENTRYPOINTS,
    extension: /\.svelte$/u
  });

  it.each(svelte.map(file => path.relative(ENTRYPOINTS, file)))("%s has no hard-coded user-visible text", file => {
    expect(literalsIn(readFileSync(path.join(ENTRYPOINTS, file), "utf8"))).toEqual([]);
  });

  it("writes a command's title and description as __MSG_name__ references", () => {
    const commands = filesUnder({
      directory: ENTRYPOINTS,
      extension: /\.command\.ts$/u
    });
    expect(commands).not.toEqual([]);
    const literal = commands.flatMap(file =>
      [...readFileSync(file, "utf8").matchAll(/^\s*(?:title|description): "(?!__MSG_)([^"]*)"/gmu)].map(
        match => `${path.basename(file)}: ${match[1] ?? ""}`
      )
    );
    expect(literal).toEqual([]);
  });

  it("references only messages the default catalog has", () => {
    const sources = [
      ...filesUnder({
        directory: ENTRYPOINTS,
        extension: /\.(?:ts|svelte)$/u
      }),
      repositoryPath("jetbrains/intellij-svelte.config.ts")
    ];
    const names = sources.flatMap(file =>
      [...readFileSync(file, "utf8").matchAll(MESSAGE_REFERENCE)].map(match => match[1] ?? "")
    );
    const known = new Set(Object.keys(CATALOGS.en));
    expect(names.filter(name => !known.has(name))).toEqual([]);
  });
});
