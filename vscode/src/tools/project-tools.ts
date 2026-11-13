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

const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
};

const isSkippedEntry = (entry: DirectoryEntry): boolean =>
  (entry.isDirectory && SKIPPED_NAMES.has(entry.name)) || SKIPPED_EXTENSIONS.has(extensionOf(entry.name));

const hasSkippedSegment = (relativePath: string): boolean =>
  relativePath.split("/").some(segment => SKIPPED_NAMES.has(segment));

type FileText =
  | {
      readonly kind: "lines";
      readonly lines: readonly string[];
    }
  | {
      readonly kind: "unreadable";
      readonly reason: string;
    };

const decodeText = (bytes: Uint8Array, limits: ToolLimits): FileText => {
  if (bytes.byteLength > limits.maxFileBytes) {
    return {
      kind: "unreadable",
      reason: `too large to show (${bytes.byteLength} bytes)`
    };
  }

  if (bytes.subarray(0, BINARY_SAMPLE_BYTES).includes(NUL_BYTE)) {
    return {
      kind: "unreadable",
      reason: "a binary file"
    };
  }

  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const lines = text.split(/\r\n|\r|\n/);
    return {
      kind: "lines",
      lines: lines.at(-1) === "" ? lines.slice(0, -1) : lines
    };
  } catch {
    return {
      kind: "unreadable",
      reason: "not UTF-8 text"
    };
  }
};

const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/g;
const escapeRegex = (text: string): string => text.replace(REGEX_SPECIALS, "\\$&");

const DOUBLE_STAR_SLASH = "\u0000";
const DOUBLE_STAR = "\u0001";

/** A glob with a slash matches the project path, one without matches the file name. */
export const globMatcher = (glob: string): ((path: string) => boolean) => {
  const source = escapeRegex(glob)
    .replaceAll("\\*\\*/", DOUBLE_STAR_SLASH)
    .replaceAll("\\*\\*", DOUBLE_STAR)
    .replaceAll("\\*", "[^/]*")
    .replaceAll("\\?", "[^/]")
    .replaceAll(DOUBLE_STAR_SLASH, "(?:.*/)?")
    .replaceAll(DOUBLE_STAR, ".*");
  const expression = new RegExp(`^${source}$`);
  const isPathGlob = glob.includes("/");
  return path => expression.test(isPathGlob ? path : (path.split("/").at(-1) ?? path));
};

/** The pattern as a regular expression, or as plain text when it is not a valid one. */
const patternOf = (text: string): RegExp => {
  try {
    return new RegExp(text);
  } catch {
    return new RegExp(escapeRegex(text));
  }
};

const footer = (isShown: boolean, text: string): string => (isShown ? `\n${text}` : "");

const join = (parent: string, name: string): string => (parent === "" ? name : `${parent}/${name}`);

type Inside =
  | {
      readonly kind: "inside";
      readonly path: string;
    }
  | {
      readonly kind: "refused";
      readonly reason: string;
    };

const insideProject = (requested: string, display: string): Inside => {
  const scope = resolveInside("", requested);
  if (scope.kind === "outside") {
    return {
      kind: "refused",
      reason: scope.reason
    };
  }

  if (hasSkippedSegment(scope.relativePath)) {
    return {
      kind: "refused",
      reason: `${display} is in a folder the tools skip (build output, dependencies or VCS)`
    };
  }

  return {
    kind: "inside",
    path: scope.relativePath
  };
};

/** Runs the model's read-only tool calls inside the project: never outside it, never build output or binaries. */
export class ProjectTools {
  readonly #files: ProjectFiles;
  readonly #limits: ToolLimits;

  constructor(files: ProjectFiles, limits: ToolLimits = DEFAULT_LIMITS) {
    this.#files = files;
    this.#limits = limits;
  }

  async run(call: ToolCall): Promise<ToolResult> {
    switch (call.kind) {
      case "list":
        return {
          call,
          progress: `Listing ${call.directory ?? "the project"}`,
          text: this.#cap(await this.#list(call.directory))
        };
      case "read":
        return {
          call,
          progress: `Reading ${call.path}`,
          text: this.#cap(await this.#read(call.path, call.lines))
        };
      case "search":
        return {
          call,
          progress: `Searching for ${call.pattern}`,
          text: this.#cap(await this.#search(call.pattern, call.glob))
        };
    }
  }

  #cap(text: string): string {
    const max = this.#limits.maxResultLength;
    return text.slice(0, max) + footer(text.length > max, `… (cut to ${max} characters)`);
  }

  #clip(line: string): string {
    const max = this.#limits.maxLineLength;
    return line.length > max ? `${line.slice(0, max)}…` : line;
  }

  async #list(directory: ProjectPath | undefined): Promise<string> {
    const display = directory ?? "the project root";
    const resolved = insideProject(directory ?? "", display);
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
    return (shown.join("\n") || "(empty)") + footer(more > 0, `… and ${more} more`);
  }

  async #read(file: ProjectPath, requested: LineRange | undefined): Promise<string> {
    const resolved = insideProject(file, file);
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
    const more = footer(last < requestedLast, `… (${lines.length} lines in all; read from line ${last + 1} for more)`);
    return `${file} lines ${first}-${last} of ${lines.length}\n${numbered}${more}`;
  }

  async #fileText(path: string): Promise<FileText> {
    const bytes = await this.#files.read(path);
    return bytes === undefined
      ? {
          kind: "unreadable",
          reason: "does not exist or is not a file"
        }
      : decodeText(bytes, this.#limits);
  }

  async #search(patternText: string, glob: string | undefined): Promise<string> {
    const pattern = patternOf(patternText);
    const matchesGlob = glob === undefined ? () => true : globMatcher(glob);
    const matches: string[] = [];
    let filesSearched = 0;
    const isDone = (): boolean =>
      matches.length >= this.#limits.maxMatches || filesSearched >= this.#limits.maxFilesSearched;
    const walk = async (folder: string): Promise<void> => {
      const entries = (await this.#files.list(folder)) ?? [];
      for (const entry of entries.toSorted((left, right) => left.name.localeCompare(right.name))) {
        if (isDone()) {
          return;
        }

        if (isSkippedEntry(entry)) {
          continue;
        }

        const path = join(folder, entry.name);
        if (entry.isDirectory) {
          await walk(path);
        } else if (matchesGlob(path)) {
          filesSearched += 1;
          matches.push(...(await this.#matchesIn(path, pattern, this.#limits.maxMatches - matches.length)));
        }
      }
    };
    await walk("");

    if (matches.length === 0) {
      return `No matches for ${patternText}`;
    }

    const isFull = matches.length >= this.#limits.maxMatches;
    return matches.join("\n") + footer(isFull, `… (stopped at ${this.#limits.maxMatches} matches)`);
  }

  async #matchesIn(path: string, pattern: RegExp, room: number): Promise<readonly string[]> {
    const text = await this.#fileText(path);
    if (text.kind === "unreadable") {
      return [];
    }

    return text.lines
      .flatMap((line, index) => (pattern.test(line) ? [`${path}:${index + 1}: ${this.#clip(line.trim())}`] : []))
      .slice(0, room);
  }
}
