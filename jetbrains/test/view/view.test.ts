import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { ChoiceScope, DEFAULT_EFFORT_ID } from "@ide-code-walkthrough/shared/protocol";
import type { RecentView } from "@ide-code-walkthrough/shared/protocol";
import { describe, expect, it } from "vitest";

import { areaColor } from "@/jetbrains/src/view/art/area-color.ts";
import { effortArt, effortIconFile } from "@/jetbrains/src/view/art/icon-art.ts";
import type { Icons } from "@/jetbrains/src/view/art/icons.ts";
import { createModelFiles, modelSvg } from "@/jetbrains/src/view/art/model-art.ts";
import { markdownHtml, subtitlesHtml } from "@/jetbrains/src/view/html.ts";
import { effortRows, recentRows } from "@/jetbrains/src/view/menus.ts";
import { brand } from "@/shared/src/brand.ts";

const icons: Icons = {
  effort: id => id,
  model: () => "model.svg"
};

describe("markdownHtml", () => {
  it("writes agent markup as text", () => {
    expect(markdownHtml("<img src=x onerror=alert(1)>")).not.toContain("<img");
  });

  it("spaces each block from the one before it, and none above the first", () => {
    const html = markdownHtml("first\n\nsecond");
    expect(html).toContain('<body><p>first</p><div style="margin-top: 8px"><p>second</p></div></body>');
  });

  it("links only web addresses", () => {
    expect(markdownHtml("[a](https://example.com)")).toContain('<a href="https://example.com">a</a>');
    expect(markdownHtml("[b](file:///c:/secret)")).not.toContain("<a ");
  });
});

describe("subtitlesHtml", () => {
  it("adds nothing between the spans, which hold the text's own spacing", () => {
    const html = subtitlesHtml({
      spans: [
        {
          text: "run",
          word: -1
        },
        {
          text: ".",
          word: -1
        }
      ],
      currentWord: -1
    });
    expect(html).toContain("<body>run.</body>");
  });

  it("lights the spoken word", () => {
    const html = subtitlesHtml({
      spans: [
        {
          text: "one",
          word: 0
        },
        {
          text: "two",
          word: 1
        }
      ],
      currentWord: 1
    });
    expect(html).toMatch(/one<\/font><span style="background-color: #[\da-f]{6}; color: #[\da-f]{6}">two<\/span>/);
  });
});

describe("recentRows", () => {
  it("gives each chat what opens it and what removes it", () => {
    const recent: RecentView = {
      id: brand<RecentView["id"]>("a"),
      title: "A long title",
      updatedAt: brand<RecentView["updatedAt"]>(0),
      agentName: null
    };
    const rows = recentRows({
      recents: [recent],
      now: 0,
      model: null,
      icons
    });
    expect(rows[0]?.title).toBe("A long title");
    expect(rows[0]?.press).toEqual({
      type: "openRecent",
      id: "a"
    });
    expect(rows[0]?.remove).toEqual({
      type: "deleteRecent",
      id: "a"
    });
  });
});

describe("icon files", () => {
  it("names every effort picture the menus ask for", () => {
    expect(effortArt().map(art => art.file)).toContain(effortIconFile(""));
  });

  it("draws a logo at the icon's size in the theme's color, keeping the whole drawing", () => {
    const logo = `data:image/svg+xml;base64,${btoa('<?xml version="1.0"?><svg width="40" height="40"><path fill="currentColor"/></svg>')}`;
    const svg = modelSvg({
      logo,
      color: "#123456"
    });
    expect(svg).toMatch(/^<svg width="16" height="16" viewBox="0 0 40 40" fill="#123456">/);
    expect(svg).not.toContain("currentColor");
  });

  it("draws the placeholder without a logo, and a badge beside it", () => {
    const plain = modelSvg({ color: "#123456" });
    const badged = modelSvg({
      badge: "key",
      color: "#123456"
    });
    expect(plain).not.toContain("<circle");
    expect(badged).toContain("<circle");
    expect(badged).toContain('width="12"');
  });

  it("writes a picture once, so the IDE never reads one that is being written again after a hot swap", () => {
    const folder = mkdtempSync(path.join(tmpdir(), "model-art-"));
    const file = createModelFiles(folder)({ badge: "key" });
    const longAgo = new Date("2020-01-01");
    utimesSync(file, longAgo, longAgo);
    expect(createModelFiles(folder)({ badge: "key" })).toBe(file);
    expect(statSync(file).mtime).toEqual(longAgo);
    expect(readFileSync(file, "utf8")).toMatch(/^<svg/);
    expect(readdirSync(folder)).toHaveLength(2);
    rmSync(folder, { recursive: true });
  });

  it("gives an area a hue of its own, dark on a light theme and light on a dark one", () => {
    const host = areaColor("Host");
    expect(host).toMatch(/^light-dark\(oklch\(0\.4 [\d.]+ (\d+)\), oklch\(0\.8 [\d.]+ \1\)\)$/);
    expect(host).not.toBe(areaColor("Panel core"));
  });
});

describe("effortRows", () => {
  it.each(Object.values(ChoiceScope))("says a pick changes the effort of the %s", scope => {
    const rows = effortRows({
      effort: {
        current: DEFAULT_EFFORT_ID,
        levels: []
      },
      icons,
      scope
    });
    expect(rows[0]?.press).toEqual({
      type: "setEffort",
      effort: DEFAULT_EFFORT_ID,
      scope
    });
  });
});
