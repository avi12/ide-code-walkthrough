// The `search` tool: a walk of the project for lines that match, in files a glob may narrow.
import { posix } from "node:path";

import { escapeRegex } from "@/shared/src/index.ts";
import { DEFAULT_TOOL_LIMITS, FileTextKind } from "@/shared/src/node/project-scope.ts";

import { fileText, isSkippedEntry } from "./project-files.ts";
import type { ProjectFiles } from "./project-files.ts";
import { clip, footer } from "./tool-output.ts";

const DOUBLE_STAR_SLASH = "\u0000";
const DOUBLE_STAR = "\u0001";

/** A glob with a slash matches the project path, one without matches the file name. */
export function globMatcher(glob: string) {
  const source = escapeRegex(glob)
    .replaceAll("\\*\\*/", DOUBLE_STAR_SLASH)
    .replaceAll("\\*\\*", DOUBLE_STAR)
    .replaceAll("\\*", "[^/]*")
    .replaceAll("\\?", "[^/]")
    .replaceAll(DOUBLE_STAR_SLASH, "(?:.*/)?")
    .replaceAll(DOUBLE_STAR, ".*");
  const expression = new RegExp(`^${source}$`);
  const isPathGlob = glob.includes("/");
  return (path: string) => expression.test(isPathGlob ? path : (path.split("/").at(-1) ?? path));
}

/** The pattern as a regular expression, or as plain text when it is not a valid one. */
function patternOf(text: string) {
  try {
    return new RegExp(text);
  } catch {
    return new RegExp(escapeRegex(text));
  }
}

async function matchesIn({ files, path, pattern }: { files: ProjectFiles; path: string; pattern: RegExp }) {
  const text = await fileText({
    files,
    path
  });
  if (text.kind === FileTextKind.UNREADABLE) {
    return [] satisfies readonly string[];
  }

  return text.lines.flatMap((line, index) =>
    pattern.test(line) ? [`${path}:${index + 1}: ${clip(line.trim())}`] : []
  );
}

export async function search({
  files,
  patternText,
  glob
}: {
  files: ProjectFiles;
  patternText: string;
  glob: string | undefined;
}) {
  const pattern = patternOf(patternText);
  const isSearched = globMatcher(glob ?? "*");
  const { maxMatches, maxFilesSearched } = DEFAULT_TOOL_LIMITS;
  const matches: string[] = [];
  let filesSearched = 0;
  function isDone() {
    return matches.length >= maxMatches || filesSearched >= maxFilesSearched;
  }
  async function walk(folder: string) {
    const entries = (await files.list(folder)) ?? [];
    for (const entry of entries.toSorted((left, right) => left.name.localeCompare(right.name))) {
      if (isDone()) {
        return;
      }

      if (isSkippedEntry(entry)) {
        continue;
      }

      const path = posix.join(folder, entry.name);
      if (entry.isDirectory) {
        await walk(path);
      } else if (isSearched(path)) {
        filesSearched += 1;
        const found = await matchesIn({
          files,
          path,
          pattern
        });
        matches.push(...found.slice(0, maxMatches - matches.length));
      }
    }
  }
  await walk("");

  if (matches.length === 0) {
    return `No matches for ${patternText}`;
  }

  return (
    matches.join("\n") +
    footer({
      isShown: matches.length >= maxMatches,
      text: `… (stopped at ${maxMatches} matches)`
    })
  );
}
