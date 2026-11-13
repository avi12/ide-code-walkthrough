import { readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";

import type { ProjectPath } from "@/shared/src/model.ts";
import { splitLines } from "@/shared/src/walkthrough/fenced-blocks.ts";

export type Resolved =
  | {
      readonly kind: "inside";
      readonly path: string;
    }
  | {
      readonly kind: "refused";
      readonly reason: string;
    };

export type FileText =
  | {
      readonly kind: "lines";
      readonly lines: readonly string[];
    }
  | {
      readonly kind: "unreadable";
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

export function isDirectory(target: string) {
  try {
    return statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function isBinary(bytes: Uint8Array) {
  return bytes.subarray(0, BINARY_SAMPLE_BYTES).includes(0);
}

function decode(bytes: Uint8Array) {
  if (isBinary(bytes)) {
    return {
      kind: "unreadable",
      reason: "a binary file"
    } satisfies FileText;
  }

  try {
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true
    }).decode(bytes);
    const lines = splitLines(text);
    const hasFinalNewline = lines.at(-1) === "";
    return {
      kind: "lines",
      lines: hasFinalNewline ? lines.slice(0, -1) : lines
    } satisfies FileText;
  } catch (error) {
    if (error instanceof TypeError) {
      return {
        kind: "unreadable",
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
export class ProjectScope {
  readonly root: string;
  private realRootCache: string | undefined;

  constructor(
    root: string,
    private readonly maxFileBytes: number
  ) {
    this.root = path.resolve(root);
  }

  private get realRoot() {
    this.realRootCache ??= realPathOrUndefined(this.root) ?? this.root;
    return this.realRootCache;
  }

  resolve(projectPath: ProjectPath | undefined) {
    const target = projectPath === undefined ? this.root : path.resolve(this.root, projectPath);
    const shown = this.display(projectPath);
    if (
      !isInside({
        root: this.root,
        target
      })
    ) {
      return {
        kind: "refused",
        reason: `${shown} is outside the project`
      } satisfies Resolved;
    }

    if (!exists(target)) {
      return {
        kind: "refused",
        reason: `${shown} does not exist`
      } satisfies Resolved;
    }

    const real = realPathOrUndefined(target);
    const isOutsideRoot =
      real === undefined ||
      !isInside({
        root: this.realRoot,
        target: real
      });
    if (isOutsideRoot) {
      return {
        kind: "refused",
        reason: `${shown} is outside the project`
      } satisfies Resolved;
    }

    const isHidden = path
      .relative(this.root, target)
      .split(path.sep)
      .some(segment => SKIPPED_NAMES.has(segment));
    if (isHidden) {
      return {
        kind: "refused",
        reason: `${shown} is in a folder the tools skip (build output, dependencies or VCS)`
      } satisfies Resolved;
    }

    return {
      kind: "inside",
      path: target
    } satisfies Resolved;
  }

  /** A folder the tools never enter, or a file kind they never show. */
  isSkipped(target: string) {
    const name = path.basename(target);
    const isSkippedFolder = SKIPPED_NAMES.has(name) && isDirectory(target);
    const dot = name.lastIndexOf(".");
    const extension = dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
    return isSkippedFolder || SKIPPED_EXTENSIONS.has(extension);
  }

  relative(file: string) {
    return path.relative(this.root, file).split(path.sep).join("/");
  }

  display(projectPath: ProjectPath | undefined) {
    return projectPath ?? "the project root";
  }

  readText(file: string) {
    try {
      const stats = statSync(file);
      if (!stats.isFile()) {
        return {
          kind: "unreadable",
          reason: "not a file"
        } satisfies FileText;
      }

      if (stats.size > this.maxFileBytes) {
        return {
          kind: "unreadable",
          reason: `too large to show (${stats.size} bytes)`
        } satisfies FileText;
      }

      return decode(readFileSync(file));
    } catch (error) {
      if (error instanceof Error && "code" in error) {
        return {
          kind: "unreadable",
          reason: `could not be read (${error.message})`
        } satisfies FileText;
      }

      throw error;
    }
  }
}
