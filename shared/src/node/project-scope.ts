import { readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";

import type { ProjectPath } from "@/shared/src/model.ts";
import { splitLines } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

/** How much a tool may show the model, so one call cannot flood the conversation. */
export const DEFAULT_TOOL_LIMITS = {
  maxReadLines: 300,
  maxListEntries: 200,
  maxMatches: 60,
  maxFilesSearched: 5000,
  maxFileBytes: 1024 * 1024,
  maxLineLength: 240,
  maxResultLength: 16_000
} as const;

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

function refused(reason: string) {
  return {
    kind: ResolvedPathKind.REFUSED,
    reason
  } satisfies Resolved;
}

function unreadable(reason: string) {
  return {
    kind: FileTextKind.UNREADABLE,
    reason
  } satisfies FileText;
}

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
    return unreadable("a binary file");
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
      return unreadable("not UTF-8 text (invalid bytes)");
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

  function resolve(projectPath: ProjectPath) {
    const target = path.resolve(root, projectPath);
    if (
      !isInside({
        root,
        target
      })
    ) {
      return refused(`${projectPath} is outside the project`);
    }

    if (!exists(target)) {
      return refused(`${projectPath} does not exist`);
    }

    const real = realPathOrUndefined(target);
    const isOutsideRoot =
      real === undefined ||
      !isInside({
        root: realRoot(),
        target: real
      });
    if (isOutsideRoot) {
      return refused(`${projectPath} is outside the project`);
    }

    const isHidden = path
      .relative(root, target)
      .split(path.sep)
      .some(segment => SKIPPED_NAMES.has(segment));
    if (isHidden) {
      return refused(`${projectPath} is in a folder the tools skip (build output, dependencies or VCS)`);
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
        return unreadable("not a file");
      }

      if (stats.size > maxFileBytes) {
        return unreadable(`too large to show (${stats.size} bytes)`);
      }

      return decodeLines({
        bytes: readFileSync(file),
        isMarkKept: true
      });
    } catch (error) {
      if (error instanceof Error && "code" in error) {
        return unreadable(`could not be read (${error.message})`);
      }

      throw error;
    }
  }

  return {
    root,
    resolve,
    readText
  } as const;
}

/** A project scope made by `createProjectScope`. */
export type ProjectScope = ReturnType<typeof createProjectScope>;
