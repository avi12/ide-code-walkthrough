import type { Dirent } from "node:fs";
import { readdirSync } from "node:fs";
import path from "node:path";

import type { ToolCall, ToolResult } from "@/shared/src/agent/tool-protocol.ts";
import type { ProjectPath } from "@/shared/src/model.ts";

import { globToRegExp } from "./glob.ts";
import { isDirectory, ProjectScope } from "./project-scope.ts";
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
export function asToolRunner(tools: ProjectTools) {
  return (call: ToolCall) => Promise.resolve(tools.run(call));
}

function footer({ isShown, text }: { isShown: boolean; text: string }) {
  return isShown ? `\n${text}` : "";
}

/** A search pattern as a regular expression, or as plain text when it is not a valid one. */
function patternOf(text: string) {
  try {
    return new RegExp(text);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    }

    throw error;
  }
}

interface GlobFilter {
  readonly matcher: RegExp;
  readonly isPathGlob: boolean;
}

/** A glob with a slash matches the project path, one without matches the file name. */
function globFilterOf(glob: string | undefined) {
  if (glob === undefined) {
    return undefined;
  }

  const matcher = globToRegExp(glob);
  return (
    matcher === undefined
      ? "invalid"
      : {
          matcher,
          isPathGlob: glob.includes("/")
        }
  ) satisfies GlobFilter | undefined | "invalid";
}

function compareNames({ first, second }: { first: string; second: string }) {
  if (first < second) {
    return -1;
  }

  return first > second ? 1 : 0;
}

function sortedEntries(folder: string) {
  return readdirSync(folder, { withFileTypes: true }).sort((first, second) =>
    compareNames({
      first: first.name,
      second: second.name
    })
  );
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function createProjectTools({
  rootPath,
  limits = DEFAULT_TOOL_LIMITS
}: {
  rootPath: string;
  limits?: ToolLimits;
}) {
  const scope = new ProjectScope(rootPath, limits.maxFileBytes);
  const activity = new ToolActivity(scope.root);

  function clip(line: string) {
    return line.length > limits.maxLineLength ? `${line.slice(0, limits.maxLineLength)}…` : line;
  }

  function cap(text: string) {
    return (
      text.slice(0, limits.maxResultLength) +
      footer({
        isShown: text.length > limits.maxResultLength,
        text: `… (cut to ${limits.maxResultLength} characters)`
      })
    );
  }

  function list(directory: ProjectPath | undefined) {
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
        .map(name => path.join(resolved.path, name))
        .filter(child => !scope.isSkipped(child))
        .map(child => (isDirectory(child) ? `${path.basename(child)}/` : path.basename(child)))
        .sort();
    } catch (error) {
      return `Could not list ${scope.display(directory)}: ${messageOf(error)}`;
    }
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

  function read(call: Extract<ToolCall, { kind: "read" }>) {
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
    const more = footer({
      isShown: last < requestedLast,
      text: `… (${lines.length} lines in all; read from line ${last + 1} for more)`
    });
    return `${call.path} lines ${first}-${last} of ${lines.length}\n${numbered.join("\n")}${more}`;
  }

  function matchesIn({ file, pattern, room }: { file: string; pattern: RegExp; room: number }) {
    const text = scope.readText(file);
    if (text.kind === "unreadable") {
      return [] satisfies readonly string[];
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
  }

  function search(call: Extract<ToolCall, { kind: "search" }>) {
    const pattern = patternOf(call.pattern);
    const filter = globFilterOf(call.glob);
    const matches: string[] = [];
    let filesSearched = 0;
    function isDone() {
      return matches.length >= limits.maxMatches || filesSearched >= limits.maxFilesSearched;
    }
    function isInGlob(file: string) {
      if (filter === undefined || filter === "invalid") {
        return true;
      }

      return filter.matcher.test(filter.isPathGlob ? scope.relative(file) : path.basename(file));
    }
    function walk(folder: string) {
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
          matches.push(
            ...matchesIn({
              file: child,
              pattern,
              room: limits.maxMatches - matches.length
            })
          );
        }
      }
    }
    walk(scope.root);

    if (matches.length === 0) {
      return `No matches for ${call.pattern}`;
    }

    const isFull = matches.length >= limits.maxMatches;
    return (
      matches.join("\n") +
      footer({
        isShown: isFull,
        text: `… (stopped at ${limits.maxMatches} matches)`
      })
    );
  }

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
          return {
            call,
            progress: activity.reading(call.path),
            text: cap(read(call))
          };
        case "search":
          return {
            call,
            progress: activity.searching(call.pattern),
            text: cap(search(call))
          };
      }
    }
  } satisfies ProjectTools;
}
