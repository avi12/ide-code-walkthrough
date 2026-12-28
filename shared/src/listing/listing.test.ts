import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { jetbrainsChangeNotes, parseReleases, vscodeChangelog } from "./release-notes.ts";
import { jetbrainsDescription, vscodeReadme } from "./store-page.ts";

const REPOSITORY = path.resolve(import.meta.dirname, "../../..");
/** JetBrains asks for a one line summary first, no longer than this. */
const MAX_SUMMARY_CHARS = 170;

function read(file: string) {
  return readFileSync(path.join(REPOSITORY, file), "utf8").replaceAll("\r\n", "\n");
}

interface ReleaseLine {
  readonly tag: string;
  readonly body: string | null;
  readonly publishedAt?: string;
}

function linesOf(releases: readonly ReleaseLine[]) {
  return releases
    .map(({ tag, body, publishedAt }) =>
      JSON.stringify({
        tag_name: tag,
        draft: publishedAt === undefined,
        published_at: publishedAt ?? null,
        body
      })
    )
    .join("\n");
}

const OUT: ReleaseLine = {
  tag: "v0.0.1",
  body: "### Added\r\n\r\n- First",
  publishedAt: "2026-12-15T07:52:01Z"
};
const DRAFT: ReleaseLine = {
  tag: "next",
  body: "### Fixed\n\n- A <b>bug</b>"
};

describe("the store pages", () => {
  it("are what the root README makes: run `bun run listing:pages` after editing it", () => {
    expect(read("vscode/README.md")).toBe(vscodeReadme(read("README.md")));
  });

  it("start with a short summary, and link only to full addresses", () => {
    const description = jetbrainsDescription(read("README.md"));
    const [, summary = ""] = /^<p>(.*?)<\/p>/s.exec(description) ?? [];
    expect(summary).not.toBe("");
    expect(summary.length).toBeLessThanOrEqual(MAX_SUMMARY_CHARS);
    const links = [...description.matchAll(/(?:href|src)="([^"]*)"/g)].map(([, link]) => link);
    expect(links.filter(link => !link?.startsWith("https://"))).toEqual([]);
  });

  it("say so when the README has no part for them", () => {
    expect(() => vscodeReadme("# Nothing")).toThrow("store:start");
  });
});

describe("what's new", () => {
  it("gives the draft's notes to the version being packaged, before the releases that are out", () => {
    const releases = parseReleases({
      lines: linesOf([OUT, DRAFT]),
      version: "0.0.2"
    });
    expect(releases.map(({ heading }) => heading)).toEqual(["0.0.2", "0.0.1 (2026-12-15)"]);
    expect(vscodeChangelog(releases)).toBe(
      "# Changelog\n\n## 0.0.2\n\n### Fixed\n\n- A <b>bug</b>\n\n## 0.0.1 (2026-12-15)\n\n### Added\n\n- First\n"
    );
  });

  it("calls the draft unreleased when the packaged version is already out", () => {
    const [newest] = parseReleases({
      lines: linesOf([DRAFT, OUT]),
      version: "0.0.1"
    });
    expect(newest?.heading).toBe("Unreleased");
  });

  it("shows JetBrains the newest release only, and nothing when none has notes", () => {
    const version = "0.0.2";
    const changeNotes = jetbrainsChangeNotes(
      parseReleases({
        lines: linesOf([DRAFT, OUT]),
        version
      })
    );
    expect(changeNotes).toContain("<h3>Fixed</h3>");
    expect(changeNotes).toContain("All releases</a>");
    expect(changeNotes).not.toContain("First");
    const empty = linesOf([
      {
        ...DRAFT,
        body: null
      }
    ]);
    expect(
      jetbrainsChangeNotes(
        parseReleases({
          lines: empty,
          version
        })
      )
    ).toBeUndefined();
  });
});
