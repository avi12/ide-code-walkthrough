import type { Dirent } from "node:fs";
import { readdirSync } from "node:fs";
import path from "node:path";
import type { ToolCall, ToolResult } from "@/shared/src/agent/tool-protocol.ts";
import type { ProjectPath } from "@/shared/src/model.ts";
import { globToRegExp } from "./glob.ts";
import { ProjectScope, isDirectory } from "./project-scope.ts";
import { ToolActivity } from "./tool-activity.ts";

/** Runs a read-only tool call against a project; every result is capped. */
export interface ProjectTools {
  run(call: ToolCall): ToolResult;
}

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

/** The shape `TextToolAgent` takes as `tools`. */
export const asToolRunner =
  (tools: ProjectTools) =>
  (call: ToolCall): Promise<ToolResult> =>
    Promise.resolve(tools.run(call));

const footer = (isShown: boolean, text: string): string => (isShown ? `\n${text}` : "");

/** A search pattern as a regular expression, or as plain text when it is not a valid one. */
const patternOf = (text: string): RegExp => {
  try {
    return new RegExp(text);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    }
    throw error;
  }
};

interface GlobFilter {
  readonly matcher: RegExp;
  readonly isPathGlob: boolean;
}

/** A glob with a slash matches the project path, one without matches the file name. */
const globFilterOf = (glob: string | undefined): GlobFilter | undefined | "invalid" => {
  if (glob === undefined) {
    return undefined;
  }
  const matcher = globToRegExp(glob);
  return matcher === undefined ? "invalid" : { matcher, isPathGlob: glob.includes("/") };
};

const sortedEntries = (folder: string): readonly Dirent[] =>
  readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export const createProjectTools = (
  rootPath: string,
  limits: ToolLimits = DEFAULT_TOOL_LIMITS
): ProjectTools => {
  const scope = new ProjectScope(rootPath, limits.maxFileBytes);
  const activity = new ToolActivity(scope.root);

  const clip = (line: string): string =>
    line.length > limits.maxLineLength ? `${line.slice(0, limits.maxLineLength)}…` : line;

  const cap = (text: string): string =>
    text.slice(0, limits.maxResultLength) +
    footer(text.length > limits.maxResultLength, `… (cut to ${limits.maxResultLength} characters)`);

  const list = (directory: ProjectPath | undefined): string => {
    const resolved = scope.resolve(directory);
    if (resolved.kind === "refused") {
      return resolved.reason;
    }
    if (!isDirectory(resolved.path)) {
      return `Not a folder: ${scope.display(directory)}`;
    }
    let names: string[];
    try {
      names = readdirSync(resolved.path)
        .map((name) => path.join(resolved.path, name))
        .filter((child) => !scope.isSkipped(child))
        .map((child) => (isDirectory(child) ? `${path.basename(child)}/` : path.basename(child)))
        .sort();
    } catch (error) {
      return `Could not list ${scope.display(directory)}: ${messageOf(error)}`;
    }
    const shown = names.slice(0, limits.maxListEntries);
    const more = names.length - shown.length;
    return (shown.join("\n") || "(empty)") + footer(more > 0, `… and ${more} more`);
  };

  const read = (call: Extract<ToolCall, { kind: "read" }>): string => {
    const resolved = scope.resolve(call.path);
    if (resolved.kind === "refused") {
      return resolved.reason;
    }
    const text = scope.readText(resolved.path);
    if (text.kind === "unreadable") {
      return `${call.path}: ${text.reason}`;
    }
    const lines = text.lines;
    if (lines.length === 0) {
      return `${call.path} is empty`;
    }
    const first = Math.min(call.lines?.start ?? 1, lines.length);
    const requestedLast = Math.min(call.lines?.end ?? lines.length, lines.length);
    const last = Math.min(requestedLast, first + limits.maxReadLines - 1);
    const numbered: string[] = [];
    for (let number = first; number <= last; number += 1) {
      numbered.push(`${number}| ${clip(lines[number - 1] ?? "")}`);
    }
    const more = footer(
      last < requestedLast,
      `… (${lines.length} lines in all; read from line ${last + 1} for more)`
    );
    return `${call.path} lines ${first}-${last} of ${lines.length}\n${numbered.join("\n")}${more}`;
  };

  const matchesIn = (file: string, pattern: RegExp, room: number): readonly string[] => {
    const text = scope.readText(file);
    if (text.kind === "unreadable") {
      return [];
    }
    const relative = scope.relative(file);
    const found: string[] = [];
    for (const [index, line] of text.lines.entries()) {
      if (found.length >= room) {
        break;
      }
      if (pattern.test(line)) {
        found.push(`${relative}:${index + 1}: ${clip(line.trim())}`);
      }
    }
    return found;
  };

  const search = (call: Extract<ToolCall, { kind: "search" }>): string => {
    const pattern = patternOf(call.pattern);
    const filter = globFilterOf(call.glob);
    const matches: string[] = [];
    let filesSearched = 0;
    const isDone = (): boolean => matches.length >= limits.maxMatches || filesSearched >= limits.maxFilesSearched;
    const isInGlob = (file: string): boolean => {
      if (filter === undefined || filter === "invalid") {
        return true;
      }
      return filter.matcher.test(filter.isPathGlob ? scope.relative(file) : path.basename(file));
    };
    const walk = (folder: string): void => {
      let entries: readonly Dirent[];
      try {
        entries = sortedEntries(folder);
      } catch {
        return;
      }
      for (const entry of entries) {
        if (isDone()) {
          return;
        }
        const child = path.join(folder, entry.name);
        if (entry.isDirectory()) {
          if (!scope.isSkipped(child)) {
            walk(child);
          }
        } else if (entry.isFile() && !scope.isSkipped(child) && isInGlob(child)) {
          filesSearched += 1;
          matches.push(...matchesIn(child, pattern, limits.maxMatches - matches.length));
        }
      }
    };
    walk(scope.root);
    if (matches.length === 0) {
      return `No matches for ${call.pattern}`;
    }
    const isFull = matches.length >= limits.maxMatches;
    return matches.join("\n") + footer(isFull, `… (stopped at ${limits.maxMatches} matches)`);
  };

  return {
    run(call) {
      switch (call.kind) {
        case "list":
          return {
            call,
            progress: activity.listing(call.directory ?? scope.root),
            text: cap(list(call.directory))
          };
        case "read":
          return { call, progress: activity.reading(call.path), text: cap(read(call)) };
        case "search":
          return { call, progress: activity.searching(call.pattern), text: cap(search(call)) };
      }
    }
  };
};
