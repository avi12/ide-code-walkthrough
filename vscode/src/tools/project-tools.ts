import type { LineRange, ProjectPath, ToolCall, ToolResult } from "@ide-code-walkthrough/shared";

import { resolveInside } from "./workspace-scope.ts";

export interface DirectoryEntry {
  readonly name: string;
  readonly isDirectory: boolean;
}

/** The file system the tools read; paths are relative to the project root with forward slashes, "" is the root. */
export interface ProjectFiles {
  list(path: string): Promise<readonly DirectoryEntry[] | undefined>;
  read(path: string): Promise<Uint8Array | undefined>;
}

export interface ToolLimits {
  readonly maxReadLines: number;
  readonly maxListEntries: number;
  readonly maxMatches: number;
  readonly maxFilesSearched: number;
  readonly maxFileBytes: number;
  readonly maxLineLength: number;
  readonly maxResultLength: number;
}

export const DEFAULT_LIMITS: ToolLimits = {
  maxReadLines: 300,
  maxListEntries: 200,
  maxMatches: 60,
  maxFilesSearched: 5000,
  maxFileBytes: 1024 * 1024,
  maxLineLength: 240,
  maxResultLength: 16_000
};

const SKIPPED_NAMES: ReadonlySet<string> = new Set([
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

const SKIPPED_EXTENSIONS: ReadonlySet<string> = new Set([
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

const BINARY_SAMPLE_BYTES = 8000;
const NUL_BYTE = 0;

function extensionOf(name: string) {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

function isSkippedEntry(entry: DirectoryEntry) {
  return (entry.isDirectory && SKIPPED_NAMES.has(entry.name)) || SKIPPED_EXTENSIONS.has(extensionOf(entry.name));
}

function hasSkippedSegment(relativePath: string) {
  return relativePath.split("/").some(segment => SKIPPED_NAMES.has(segment));
}

type FileText =
  | {
      readonly kind: "lines";
      readonly lines: readonly string[];
    }
  | {
      readonly kind: "unreadable";
      readonly reason: string;
    };

function decodeText({ bytes, limits }: { bytes: Uint8Array; limits: ToolLimits }) {
  if (bytes.byteLength > limits.maxFileBytes) {
    return {
      kind: "unreadable",
      reason: `too large to show (${bytes.byteLength} bytes)`
    } satisfies FileText;
  }

  if (bytes.subarray(0, BINARY_SAMPLE_BYTES).includes(NUL_BYTE)) {
    return {
      kind: "unreadable",
      reason: "a binary file"
    } satisfies FileText;
  }

  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const lines = text.split(/\r\n|\r|\n/);
    return {
      kind: "lines",
      lines: lines.at(-1) === "" ? lines.slice(0, -1) : lines
    } satisfies FileText;
  } catch {
    return {
      kind: "unreadable",
      reason: "not UTF-8 text"
    } satisfies FileText;
  }
}

const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/g;
function escapeRegex(text: string) {
  return text.replace(REGEX_SPECIALS, "\\$&");
}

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

function footer({ isShown, text }: { isShown: boolean; text: string }) {
  return isShown ? `\n${text}` : "";
}

function join({ parent, name }: { parent: string; name: string }) {
  return parent === "" ? name : `${parent}/${name}`;
}

type Inside =
  | {
      readonly kind: "inside";
      readonly path: string;
    }
  | {
      readonly kind: "refused";
      readonly reason: string;
    };

function insideProject({ requested, display }: { requested: string; display: string }) {
  const scope = resolveInside({
    root: "",
    relative: requested
  });
  if (scope.kind === "outside") {
    return {
      kind: "refused",
      reason: scope.reason
    } satisfies Inside;
  }

  if (hasSkippedSegment(scope.relativePath)) {
    return {
      kind: "refused",
      reason: `${display} is in a folder the tools skip (build output, dependencies or VCS)`
    } satisfies Inside;
  }

  return {
    kind: "inside",
    path: scope.relativePath
  } satisfies Inside;
}

/** Runs the model's read-only tool calls inside the project: never outside it, never build output or binaries. */
export class ProjectTools {
  readonly #files: ProjectFiles;
  readonly #limits: ToolLimits;

  constructor(files: ProjectFiles, limits: ToolLimits = DEFAULT_LIMITS) {
    this.#files = files;
    this.#limits = limits;
  }

  async run(call: ToolCall) {
    switch (call.kind) {
      case "list":
        return {
          call,
          progress: `Listing ${call.directory ?? "the project"}`,
          text: this.#cap(await this.#list(call.directory))
        } satisfies ToolResult;
      case "read":
        return {
          call,
          progress: `Reading ${call.path}`,
          text: this.#cap(
            await this.#read({
              file: call.path,
              requested: call.lines
            })
          )
        } satisfies ToolResult;
      case "search":
        return {
          call,
          progress: `Searching for ${call.pattern}`,
          text: this.#cap(
            await this.#search({
              patternText: call.pattern,
              glob: call.glob
            })
          )
        } satisfies ToolResult;
    }
  }

  #cap(text: string) {
    const max = this.#limits.maxResultLength;
    return (
      text.slice(0, max) +
      footer({
        isShown: text.length > max,
        text: `… (cut to ${max} characters)`
      })
    );
  }

  #clip(line: string) {
    const max = this.#limits.maxLineLength;
    return line.length > max ? `${line.slice(0, max)}…` : line;
  }

  async #list(directory: ProjectPath | undefined) {
    const display = directory ?? "the project root";
    const resolved = insideProject({
      requested: directory ?? "",
      display
    });
    if (resolved.kind === "refused") {
      return resolved.reason;
    }

    const entries = await this.#files.list(resolved.path);
    if (entries === undefined) {
      return `Not a folder: ${display}`;
    }

    const names = entries
      .filter(entry => !isSkippedEntry(entry))
      .map(entry => (entry.isDirectory ? `${entry.name}/` : entry.name))
      .toSorted();
    const shown = names.slice(0, this.#limits.maxListEntries);
    const more = names.length - shown.length;
    return (
      (shown.join("\n") || "(empty)") +
      footer({
        isShown: more > 0,
        text: `… and ${more} more`
      })
    );
  }

  async #read({ file, requested }: { file: ProjectPath; requested: LineRange | undefined }) {
    const resolved = insideProject({
      requested: file,
      display: file
    });
    if (resolved.kind === "refused") {
      return resolved.reason;
    }

    const text = await this.#fileText(resolved.path);
    if (text.kind === "unreadable") {
      return `${file}: ${text.reason}`;
    }

    const { lines } = text;
    if (lines.length === 0) {
      return `${file} is empty`;
    }

    const first = Math.min(requested?.start ?? 1, lines.length);
    const requestedLast = Math.min(requested?.end ?? lines.length, lines.length);
    const last = Math.min(requestedLast, first + this.#limits.maxReadLines - 1);
    const numbered = lines
      .slice(first - 1, last)
      .map((line, offset) => `${first + offset}| ${this.#clip(line)}`)
      .join("\n");
    const more = footer({
      isShown: last < requestedLast,
      text: `… (${lines.length} lines in all; read from line ${last + 1} for more)`
    });
    return `${file} lines ${first}-${last} of ${lines.length}\n${numbered}${more}`;
  }

  async #fileText(path: string) {
    const bytes = await this.#files.read(path);
    return (
      bytes === undefined
        ? {
            kind: "unreadable",
            reason: "does not exist or is not a file"
          }
        : decodeText({
            bytes,
            limits: this.#limits
          })
    ) satisfies FileText;
  }

  async #search({ patternText, glob }: { patternText: string; glob: string | undefined }) {
    const pattern = patternOf(patternText);
    const globFilter = glob === undefined ? undefined : globMatcher(glob);
    function matchesGlob(path: string) {
      return globFilter === undefined || globFilter(path);
    }
    const matches: string[] = [];
    let filesSearched = 0;
    const isDone = () => matches.length >= this.#limits.maxMatches || filesSearched >= this.#limits.maxFilesSearched;
    const walk = async (folder: string) => {
      const entries = (await this.#files.list(folder)) ?? [];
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
            ...(await this.#matchesIn({
              path,
              pattern,
              room: this.#limits.maxMatches - matches.length
            }))
          );
        }
      }
    };
    await walk("");

    if (matches.length === 0) {
      return `No matches for ${patternText}`;
    }

    const isFull = matches.length >= this.#limits.maxMatches;
    return (
      matches.join("\n") +
      footer({
        isShown: isFull,
        text: `… (stopped at ${this.#limits.maxMatches} matches)`
      })
    );
  }

  async #matchesIn({ path, pattern, room }: { path: string; pattern: RegExp; room: number }) {
    const text = await this.#fileText(path);
    if (text.kind === "unreadable") {
      return [] satisfies readonly string[];
    }

    return text.lines
      .flatMap((line, index) => (pattern.test(line) ? [`${path}:${index + 1}: ${this.#clip(line.trim())}`] : []))
      .slice(0, room);
  }
}
