// The `search` tool: a walk of the project for lines that match, in files a glob may narrow.
import { escapeRegex } from "@/shared/src/index.ts";
import { FileTextKind } from "@/shared/src/node/project-scope.ts";

import { fileText, isSkippedEntry } from "./project-files.ts";
import type { ToolContext } from "./project-files.ts";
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

function join({ parent, name }: { parent: string; name: string }) {
  return parent === "" ? name : `${parent}/${name}`;
}

async function matchesIn({
  files,
  limits,
  path,
  pattern,
  room
}: ToolContext & {
  path: string;
  pattern: RegExp;
  room: number;
}) {
  const text = await fileText({
    files,
    limits,
    path
  });
  if (text.kind === FileTextKind.UNREADABLE) {
    return [] satisfies readonly string[];
  }

  return text.lines
    .flatMap((line, index) =>
      pattern.test(line)
        ? [
            `${path}:${index + 1}: ${clip({
              line: line.trim(),
              limits
            })}`
          ]
        : []
    )
    .slice(0, room);
}

export async function search({
  files,
  limits,
  patternText,
  glob
}: ToolContext & {
  patternText: string;
  glob: string | undefined;
}) {
  const pattern = patternOf(patternText);
  const globFilter = glob === undefined ? undefined : globMatcher(glob);
  function matchesGlob(path: string) {
    return globFilter === undefined || globFilter(path);
  }
  const matches: string[] = [];
  let filesSearched = 0;
  function isDone() {
    return matches.length >= limits.maxMatches || filesSearched >= limits.maxFilesSearched;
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

      const path = join({
        parent: folder,
        name: entry.name
      });
      if (entry.isDirectory) {
        await walk(path);
      } else if (matchesGlob(path)) {
        filesSearched += 1;
        matches.push(
          ...(await matchesIn({
            files,
            limits,
            path,
            pattern,
            room: limits.maxMatches - matches.length
          }))
        );
      }
    }
  }
  await walk("");

  if (matches.length === 0) {
    return `No matches for ${patternText}`;
  }

  const isFull = matches.length >= limits.maxMatches;
  return (
    matches.join("\n") +
    footer({
      isShown: isFull,
      text: `… (stopped at ${limits.maxMatches} matches)`
    })
  );
}
