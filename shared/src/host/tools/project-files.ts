// The project's files as the tools see them: what they skip, and what of a file can be read as text.
import { posix } from "node:path";

import type { FileText, Resolved, ToolLimits } from "@/shared/src/node/index.ts";
import {
  decodeLines,
  FileTextKind,
  ResolvedPathKind,
  SKIPPED_EXTENSIONS,
  SKIPPED_NAMES
} from "@/shared/src/node/project-scope.ts";

export interface DirectoryEntry {
  readonly name: string;
  readonly isDirectory: boolean;
}

/** The file system the tools read; paths are relative to the project root with forward slashes, "" is the root. */
export interface ProjectFiles {
  list(path: string): Promise<readonly DirectoryEntry[] | undefined>;
  read(path: string): Promise<Uint8Array | undefined>;
}

export interface ToolContext {
  readonly files: ProjectFiles;
  readonly limits: ToolLimits;
}

const WINDOWS_DRIVE = /^[A-Za-z]:/;

function extensionOf(name: string) {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

export function isSkippedEntry(entry: DirectoryEntry) {
  return (entry.isDirectory && SKIPPED_NAMES.has(entry.name)) || SKIPPED_EXTENSIONS.has(extensionOf(entry.name));
}

function refused(reason: string) {
  return {
    kind: ResolvedPathKind.REFUSED,
    reason
  } satisfies Resolved;
}

/**
 * The forward-slash path of `requested` under the project root ("" is the root itself); refuses absolute paths, any
 * `..` that leaves the root and the folders the tools skip.
 */
export function insideProject({ requested, display }: { requested: string; display: string }) {
  const slashed = requested.trim().replaceAll("\\", "/");
  const isAbsolute = slashed.startsWith("/") || WINDOWS_DRIVE.test(slashed);
  if (isAbsolute) {
    return refused(`${requested} is not relative to the project`);
  }

  const normalized = posix.normalize(slashed);
  const isEscaping = normalized === ".." || normalized.startsWith("../");
  if (isEscaping) {
    return refused(`${requested} is outside the project`);
  }

  if (normalized.split("/").some(segment => SKIPPED_NAMES.has(segment))) {
    return refused(`${display} is in a folder the tools skip (build output, dependencies or VCS)`);
  }

  return {
    kind: ResolvedPathKind.INSIDE,
    path: normalized === "." ? "" : normalized
  } satisfies Resolved;
}

export async function fileText({ files, limits, path }: ToolContext & { path: string }) {
  const bytes = await files.read(path);
  if (bytes === undefined) {
    return {
      kind: FileTextKind.UNREADABLE,
      reason: "does not exist or is not a file"
    } satisfies FileText;
  }

  if (bytes.byteLength > limits.maxFileBytes) {
    return {
      kind: FileTextKind.UNREADABLE,
      reason: `too large to show (${bytes.byteLength} bytes)`
    } satisfies FileText;
  }

  return decodeLines({ bytes });
}
