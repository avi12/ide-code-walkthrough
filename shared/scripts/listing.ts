import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { z } from "zod";

import { jetbrainsChangeNotes, parseReleases, vscodeChangelog } from "@/shared/src/listing/release-notes.ts";
import { jetbrainsDescription, vscodeReadme } from "@/shared/src/listing/store-page.ts";

/**
 * Writes what the two stores show about the product.
 *
 * - `bun shared/scripts/listing.ts pages` makes the store pages from the root README. VS Code's is committed, so run it
 *   after editing a part between `store:start` and `store:end`
 * - `bun shared/scripts/listing.ts notes` makes them too, and "What's new" from the notes of the GitHub releases, read with `gh`.
 *   They are not committed; packaging runs this. Without `gh` or a network the package has no notes, unless `--strict`
 */
const REPOSITORY = fileURLToPath(new URL("../../", import.meta.url));
const OUTPUTS = {
  VSCODE_README: "vscode/README.md",
  VSCODE_CHANGELOG: "vscode/CHANGELOG.md",
  JETBRAINS_DESCRIPTION: "jetbrains/gen/description.html",
  JETBRAINS_CHANGE_NOTES: "jetbrains/gen/change-notes.html"
} as const;
const Command = {
  PAGES: "pages",
  NOTES: "notes"
} as const;
const RELEASE_FIELDS = ".[] | {tag_name, draft, published_at, body} | tojson";

const packageSchema = z.object({ version: z.string() });

function read(file: string) {
  return readFileSync(path.join(REPOSITORY, file), "utf8");
}

function write({ file, content }: { file: (typeof OUTPUTS)[keyof typeof OUTPUTS]; content: string }) {
  const target = path.join(REPOSITORY, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function writePages() {
  const readme = read("README.md");
  write({
    file: OUTPUTS.VSCODE_README,
    content: vscodeReadme(readme)
  });
  write({
    file: OUTPUTS.JETBRAINS_DESCRIPTION,
    content: jetbrainsDescription(readme)
  });
}

/** Each release's JSON on a line; undefined when `gh` is missing, signed out or offline. */
function readReleaseLines() {
  const { status, stdout } = spawnSync(
    "gh",
    ["api", "--paginate", "repos/{owner}/{repo}/releases", "--jq", RELEASE_FIELDS],
    {
      cwd: REPOSITORY,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
      windowsHide: true
    }
  );
  return status === 0 ? stdout : undefined;
}

function writeNotes({ isStrict }: { isStrict: boolean }) {
  // Notes of an earlier run must not ship with this package
  for (const file of [OUTPUTS.VSCODE_CHANGELOG, OUTPUTS.JETBRAINS_CHANGE_NOTES]) {
    rmSync(path.join(REPOSITORY, file), { force: true });
  }

  const lines = readReleaseLines();
  const releases =
    lines === undefined
      ? []
      : parseReleases({
          lines,
          version: packageSchema.parse(JSON.parse(read("vscode/package.json"))).version
        });
  const changeNotes = jetbrainsChangeNotes(releases);
  if (changeNotes === undefined) {
    console.warn("No release notes could be read from GitHub, so this package says nothing about what is new");
    process.exitCode = isStrict ? 1 : 0;
    return;
  }

  write({
    file: OUTPUTS.VSCODE_CHANGELOG,
    content: vscodeChangelog(releases)
  });
  write({
    file: OUTPUTS.JETBRAINS_CHANGE_NOTES,
    content: changeNotes
  });
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    strict: {
      type: "boolean",
      default: false
    }
  }
});
const [command] = positionals;
switch (command) {
  case Command.PAGES:
    writePages();
    break;

  case Command.NOTES:
    writePages();
    writeNotes({ isStrict: values.strict });
    break;

  default:
    throw new Error("Say what to write: bun shared/scripts/listing.ts pages|notes [--strict]");
}
