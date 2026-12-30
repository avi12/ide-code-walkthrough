// The `list` and `read` tools.
import type { LineRange, ProjectPath } from "@/shared/src/index.ts";
import { DEFAULT_TOOL_LIMITS, FileTextKind, ResolvedPathKind } from "@/shared/src/node/project-scope.ts";

import { fileText, insideProject, isSkippedEntry } from "./project-files.ts";
import type { ProjectFiles } from "./project-files.ts";
import { clip, footer } from "./tool-output.ts";

export async function list({ files, directory }: { files: ProjectFiles; directory: ProjectPath | undefined }) {
  const resolved = insideProject(directory ?? "");
  if (resolved.kind === ResolvedPathKind.REFUSED) {
    return resolved.reason;
  }

  const entries = await files.list(resolved.path);
  if (entries === undefined) {
    return `Not a folder: ${directory ?? "the project root"}`;
  }

  const names = entries
    .filter(entry => !isSkippedEntry(entry))
    .map(entry => (entry.isDirectory ? `${entry.name}/` : entry.name))
    .toSorted();
  const shown = names.slice(0, DEFAULT_TOOL_LIMITS.maxListEntries);
  const more = names.length - shown.length;
  return (
    (shown.join("\n") || "(empty)") +
    footer({
      isShown: more > 0,
      text: `… and ${more} more`
    })
  );
}

export async function read({
  files,
  file,
  requested
}: {
  files: ProjectFiles;
  file: ProjectPath;
  requested: LineRange | undefined;
}) {
  const resolved = insideProject(file);
  if (resolved.kind === ResolvedPathKind.REFUSED) {
    return resolved.reason;
  }

  const text = await fileText({
    files,
    path: resolved.path
  });
  if (text.kind === FileTextKind.UNREADABLE) {
    return `${file}: ${text.reason}`;
  }

  const { lines } = text;
  if (lines.length === 0) {
    return `${file} is empty`;
  }

  const first = Math.min(requested?.start ?? 1, lines.length);
  const requestedLast = Math.min(requested?.end ?? lines.length, lines.length);
  const last = Math.min(requestedLast, first + DEFAULT_TOOL_LIMITS.maxReadLines - 1);
  const numbered = lines
    .slice(first - 1, last)
    .map((line, offset) => `${first + offset}| ${clip(line)}`)
    .join("\n");
  const more = footer({
    isShown: last < requestedLast,
    text: `… (${lines.length} lines in all; read from line ${last + 1} for more)`
  });
  return `${file} lines ${first}-${last} of ${lines.length}\n${numbered}${more}`;
}
