// The project's files as the tools see them: what they skip, and what of a file can be read as text.
import { SKIPPED_EXTENSIONS, SKIPPED_NAMES } from "@/shared/src/node/index.ts";
import type { FileText, ToolLimits } from "@/shared/src/node/index.ts";
import { FileTextKind } from "@/shared/src/node/project-scope.ts";

import { resolveInside } from "./workspace-scope.ts";
import { ScopeKind } from "./workspace-scope.ts";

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

const BINARY_SAMPLE_BYTES = 8000;
const NUL_BYTE = 0;

function extensionOf(name: string) {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

export function isSkippedEntry(entry: DirectoryEntry) {
  return (entry.isDirectory && SKIPPED_NAMES.has(entry.name)) || SKIPPED_EXTENSIONS.has(extensionOf(entry.name));
}

function hasSkippedSegment(relativePath: string) {
  return relativePath.split("/").some(segment => SKIPPED_NAMES.has(segment));
}

export const InsideKind = {
  INSIDE: "inside",
  REFUSED: "refused"
} as const;

type Inside =
  | {
      readonly kind: typeof InsideKind.INSIDE;
      readonly path: string;
    }
  | {
      readonly kind: typeof InsideKind.REFUSED;
      readonly reason: string;
    };

export function insideProject({ requested, display }: { requested: string; display: string }) {
  const scope = resolveInside({
    root: "",
    relative: requested
  });
  if (scope.kind === ScopeKind.OUTSIDE) {
    return {
      kind: InsideKind.REFUSED,
      reason: scope.reason
    } satisfies Inside;
  }

  if (hasSkippedSegment(scope.relativePath)) {
    return {
      kind: InsideKind.REFUSED,
      reason: `${display} is in a folder the tools skip (build output, dependencies or VCS)`
    } satisfies Inside;
  }

  return {
    kind: InsideKind.INSIDE,
    path: scope.relativePath
  } satisfies Inside;
}

function decodeText({ bytes, limits }: { bytes: Uint8Array; limits: ToolLimits }) {
  if (bytes.byteLength > limits.maxFileBytes) {
    return {
      kind: FileTextKind.UNREADABLE,
      reason: `too large to show (${bytes.byteLength} bytes)`
    } satisfies FileText;
  }

  if (bytes.subarray(0, BINARY_SAMPLE_BYTES).includes(NUL_BYTE)) {
    return {
      kind: FileTextKind.UNREADABLE,
      reason: "a binary file"
    } satisfies FileText;
  }

  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const lines = text.split(/\r\n|\r|\n/);
    return {
      kind: FileTextKind.LINES,
      lines: lines.at(-1) === "" ? lines.slice(0, -1) : lines
    } satisfies FileText;
  } catch {
    return {
      kind: FileTextKind.UNREADABLE,
      reason: "not UTF-8 text"
    } satisfies FileText;
  }
}

export async function fileText({ files, limits, path }: ToolContext & { path: string }) {
  const bytes = await files.read(path);
  return (
    bytes === undefined
      ? {
          kind: FileTextKind.UNREADABLE,
          reason: "does not exist or is not a file"
        }
      : decodeText({
          bytes,
          limits
        })
  ) satisfies FileText;
}
