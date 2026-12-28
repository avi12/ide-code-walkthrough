import { readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";

import type { ProjectPath } from "@/shared/src/model.ts";
import { splitLines } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

/** How much a tool may show the model, so one call cannot flood the conversation. */
export interface ToolLimits {
  readonly maxReadLines: number;
  readonly maxListEntries: number;
  readonly maxMatches: number;
  readonly maxFilesSearched: number;
  readonly maxFileBytes: number;
  readonly maxLineLength: number;
  readonly maxResultLength: number;
}

export const DEFAULT_TOOL_LIMITS: ToolLimits = {
  maxReadLines: 300,
  maxListEntries: 200,
  maxMatches: 60,
  maxFilesSearched: 5000,
  maxFileBytes: 1024 * 1024,
  maxLineLength: 240,
  maxResultLength: 16_000
};

export const ResolvedPathKind = {
  INSIDE: "inside",
  REFUSED: "refused"
} as const;

export type Resolved =
  | {
      readonly kind: typeof ResolvedPathKind.INSIDE;
      readonly path: string;
    }
  | {
      readonly kind: typeof ResolvedPathKind.REFUSED;
      readonly reason: string;
    };

export const FileTextKind = {
  LINES: "lines",
  UNREADABLE: "unreadable"
} as const;

export type FileText =
  | {
      readonly kind: typeof FileTextKind.LINES;
      readonly lines: readonly string[];
    }
  | {
      readonly kind: typeof FileTextKind.UNREADABLE;
      readonly reason: string;
    };

const BINARY_SAMPLE_BYTES = 8000;

export const SKIPPED_NAMES: ReadonlySet<string> = new Set([
  ".git",
  ".hg",
  ".svn",
  ".idea",
  ".gradle",
  ".venv",
  "venv",
  "__pycache__",
  "node_modules",
  "build",
  "out",
  "dist",
  "target",
  ".next",
  ".svelte-kit",
  ".output",
  "coverage"
]);

export const SKIPPED_EXTENSIONS: ReadonlySet<string> = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "ico",
  "bmp",
  "pdf",
  "zip",
  "jar",
  "class",
  "exe",
  "dll",
  "so",
  "dylib",
  "bin",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "mp3",
  "mp4",
  "wav",
  "gz",
  "7z",
  "tar",
  "lock"
]);

function isInside({ root, target }: { root: string; target: string }) {
  const relative = path.relative(root, target);
  const isEscaping = relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
  return !isEscaping;
}

function realPathOrUndefined(target: string) {
  try {
    return realpathSync(target);
  } catch {
    return undefined;
  }
}

function exists(target: string) {
  try {
    statSync(target);
    return true;
  } catch {
    return false;
  }
}

/** A file's bytes as lines; `isMarkKept` leaves a byte order mark in the text. */
export function decodeLines({ bytes, isMarkKept = false }: { bytes: Uint8Array; isMarkKept?: boolean }) {
  if (bytes.subarray(0, BINARY_SAMPLE_BYTES).includes(0)) {
    return {
      kind: FileTextKind.UNREADABLE,
      reason: "a binary file"
    } satisfies FileText;
  }

  try {
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: isMarkKept
    }).decode(bytes);
    const lines = splitLines(text);
    const hasFinalNewline = lines.at(-1) === "";
    return {
      kind: FileTextKind.LINES,
      lines: hasFinalNewline ? lines.slice(0, -1) : lines
    } satisfies FileText;
  } catch (error) {
    if (error instanceof TypeError) {
      return {
        kind: FileTextKind.UNREADABLE,
        reason: "not UTF-8 text (invalid bytes)"
      } satisfies FileText;
    }

    throw error;
  }
}

/**
 * What the read-only tools may see of a project: only paths inside the root (by the normalized path and, when it
 * exists, the real one, so a link cannot lead out), never build output, dependencies, VCS folders or binary files.
 */
export function createProjectScope({ root: given, maxFileBytes }: { root: string; maxFileBytes: number }) {
  const root = path.resolve(given);
  let realRootCache: string | undefined;
  function realRoot() {
    realRootCache ??= realPathOrUndefined(root) ?? root;
    return realRootCache;
  }
  function display(projectPath: ProjectPath | undefined) {
    return projectPath ?? "the project root";
  }

  function resolve(projectPath: ProjectPath | undefined) {
    const target = projectPath === undefined ? root : path.resolve(root, projectPath);
    const shown = display(projectPath);
    if (
      !isInside({
        root,
        target
      })
    ) {
      return {
        kind: ResolvedPathKind.REFUSED,
        reason: `${shown} is outside the project`
      } satisfies Resolved;
    }

    if (!exists(target)) {
      return {
        kind: ResolvedPathKind.REFUSED,
        reason: `${shown} does not exist`
      } satisfies Resolved;
    }

    const real = realPathOrUndefined(target);
    const isOutsideRoot =
      real === undefined ||
      !isInside({
        root: realRoot(),
        target: real
      });
    if (isOutsideRoot) {
      return {
        kind: ResolvedPathKind.REFUSED,
        reason: `${shown} is outside the project`
      } satisfies Resolved;
    }

    const isHidden = path
      .relative(root, target)
      .split(path.sep)
      .some(segment => SKIPPED_NAMES.has(segment));
    if (isHidden) {
      return {
        kind: ResolvedPathKind.REFUSED,
        reason: `${shown} is in a folder the tools skip (build output, dependencies or VCS)`
      } satisfies Resolved;
    }

    return {
      kind: ResolvedPathKind.INSIDE,
      path: target
    } satisfies Resolved;
  }

  function readText(file: string) {
    try {
      const stats = statSync(file);
      if (!stats.isFile()) {
        return {
          kind: FileTextKind.UNREADABLE,
          reason: "not a file"
        } satisfies FileText;
      }

      if (stats.size > maxFileBytes) {
        return {
          kind: FileTextKind.UNREADABLE,
          reason: `too large to show (${stats.size} bytes)`
        } satisfies FileText;
      }

      return decodeLines({
        bytes: readFileSync(file),
        isMarkKept: true
      });
    } catch (error) {
      if (error instanceof Error && "code" in error) {
        return {
          kind: FileTextKind.UNREADABLE,
          reason: `could not be read (${error.message})`
        } satisfies FileText;
      }

      throw error;
    }
  }

  return {
    root,
    resolve,
    relative: (file: string) => path.relative(root, file).split(path.sep).join("/"),
    display,
    readText
  } as const;
}

/** A project scope made by `createProjectScope`. */
export type ProjectScope = ReturnType<typeof createProjectScope>;
