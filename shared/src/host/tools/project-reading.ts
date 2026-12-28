// The `list` and `read` tools.
import type { LineRange, ProjectPath } from "@/shared/src/index.ts";
import { FileTextKind, ResolvedPathKind } from "@/shared/src/node/project-scope.ts";

import { fileText, insideProject, isSkippedEntry } from "./project-files.ts";
import type { ToolContext } from "./project-files.ts";
import { clip, footer } from "./tool-output.ts";

export async function list({ files, limits, directory }: ToolContext & { directory: ProjectPath | undefined }) {
  const display = directory ?? "the project root";
  const resolved = insideProject({
    requested: directory ?? "",
    display
  });
  if (resolved.kind === ResolvedPathKind.REFUSED) {
    return resolved.reason;
  }

  const entries = await files.list(resolved.path);
  if (entries === undefined) {
    return `Not a folder: ${display}`;
  }

  const names = entries
    .filter(entry => !isSkippedEntry(entry))
    .map(entry => (entry.isDirectory ? `${entry.name}/` : entry.name))
    .toSorted();
  const shown = names.slice(0, limits.maxListEntries);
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
  limits,
  file,
  requested
}: ToolContext & {
  file: ProjectPath;
  requested: LineRange | undefined;
}) {
  const resolved = insideProject({
    requested: file,
    display: file
  });
  if (resolved.kind === ResolvedPathKind.REFUSED) {
    return resolved.reason;
  }

  const text = await fileText({
    files,
    limits,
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
  const last = Math.min(requestedLast, first + limits.maxReadLines - 1);
  const numbered = lines
    .slice(first - 1, last)
    .map(
      (line, offset) =>
        `${first + offset}| ${clip({
          line,
          limits
        })}`
    )
    .join("\n");
  const more = footer({
    isShown: last < requestedLast,
    text: `… (${lines.length} lines in all; read from line ${last + 1} for more)`
  });
  return `${file} lines ${first}-${last} of ${lines.length}\n${numbered}${more}`;
}
