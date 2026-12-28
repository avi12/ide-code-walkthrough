// The notes of the GitHub releases as each store shows them. They are written once, in the releases: what is not out yet
// is in the draft `next`, which `.github/workflows/release.yml` publishes under the version's tag.
import { z } from "zod";

import { nonBlank } from "@/shared/src/text.ts";

import { RELEASES_PAGE, storeHtml } from "./store-page.ts";

const VERSION_TAG = /^v(?<version>\d.*)$/;
const UNRELEASED = "Unreleased";
const DAY_LENGTH = "2026-01-31".length;

/** A release as GitHub's API gives it. */
const releaseSchema = z.object({
  tag_name: z.string(),
  draft: z.boolean(),
  published_at: z.string().nullable(),
  body: z.string().nullable()
});

type Release = z.infer<typeof releaseSchema>;

interface ReleaseNotes {
  readonly heading: string;
  readonly notes: string;
}

function headingOf({
  release,
  isPackagedVersionOut,
  version
}: {
  release: Release;
  isPackagedVersionOut: boolean;
  version: string;
}) {
  if (release.draft) {
    return isPackagedVersionOut ? UNRELEASED : version;
  }

  const released = VERSION_TAG.exec(release.tag_name)?.groups?.["version"] ?? release.tag_name;
  const day = release.published_at?.slice(0, DAY_LENGTH);
  return day === undefined ? released : `${released} (${day})`;
}

/**
 * Reads the notes out of GitHub's releases.
 *
 * @param options - `lines` is one release's JSON on each line, newest first; `version` is the one being packaged, which
 *   the draft's notes are for unless it is already out.
 * @returns Each release that has notes, newest first.
 * @example
 *   const notes = parseReleases({ lines: output, version: "0.0.2" });
 */
export function parseReleases({ lines, version }: { lines: string; version: string }) {
  const releases = lines
    .split("\n")
    .filter(line => line.trim() !== "")
    .map(line => releaseSchema.parse(JSON.parse(line)));
  const isPackagedVersionOut = releases.some(release => !release.draft && release.tag_name === `v${version}`);
  // GitHub lists a draft by when it was made, which may be before the last release
  const newestFirst = [...releases.filter(release => release.draft), ...releases.filter(release => !release.draft)];
  return newestFirst.flatMap(release => {
    const notes = nonBlank(release.body?.replaceAll("\r\n", "\n"))?.trim();
    return notes === undefined
      ? []
      : [
          {
            heading: headingOf({
              release,
              isPackagedVersionOut,
              version
            }),
            notes
          } satisfies ReleaseNotes
        ];
  });
}

/**
 * The changelog VS Code shows in its own tab: every release.
 *
 * @param releases - The notes, newest first.
 * @returns The Markdown of `vscode/CHANGELOG.md`.
 * @example
 *   writeFileSync("vscode/CHANGELOG.md", vscodeChangelog(releases));
 */
export function vscodeChangelog(releases: readonly ReleaseNotes[]) {
  return ["# Changelog", ...releases.map(({ heading, notes }) => `## ${heading}\n\n${notes}`)].join("\n\n") + "\n";
}

/**
 * What JetBrains shows as "What's new": the newest release, and a link to the ones before it.
 *
 * @param releases - The notes, newest first.
 * @returns The HTML of `<change-notes>`, or undefined when no release has notes.
 * @example
 *   const changeNotes = jetbrainsChangeNotes(releases);
 */
export function jetbrainsChangeNotes([newest]: readonly ReleaseNotes[]) {
  return newest === undefined ? undefined : storeHtml(`${newest.notes}\n\n[All releases](${RELEASES_PAGE})`);
}
