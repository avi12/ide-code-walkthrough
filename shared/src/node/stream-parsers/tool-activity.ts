import type { StreamSignal } from "@/shared/src/agent/run/run-transcript.ts";
import { StreamSignalKind } from "@/shared/src/agent/run/run-transcript.ts";
import { searchProgress } from "@/shared/src/search-progress.ts";

import type { JsonObject } from "./json-lines.ts";
import { stringOf } from "./json-lines.ts";

export const ToolAction = {
  READ: "read",
  SEARCH: "search",
  LIST: "list",
  RUN: "run"
} as const;

export type ToolAction = (typeof ToolAction)[keyof typeof ToolAction];

/** One CLI's name for a tool: what it does, and the input members that may hold its target, in order. */
export interface ToolUse {
  readonly action: ToolAction;
  readonly targetNames: readonly string[];
}

export function toolUse({ action, targetNames }: { action: ToolAction; targetNames: readonly string[] }) {
  return {
    action,
    targetNames
  } satisfies ToolUse;
}

export type ToolVocabulary = Readonly<Record<string, ToolUse>>;

const MAX_LENGTH = 80;

function normalize(path: string) {
  return path.trim().replaceAll("\\", "/");
}

function trimTrailingSlashes(path: string) {
  return path.replace(/\/+$/, "");
}

function firstString({ input, names }: { input: JsonObject | undefined; names: readonly string[] }) {
  if (input === undefined) {
    return undefined;
  }

  for (const name of names) {
    const value = stringOf({
      json: input,
      name
    });
    if (value !== undefined) {
      return value;
    }
  }
  return undefined;
}

function shorten(text: string) {
  const singleLine = text.split(/\r\n|\n|\r/)[0] ?? "";
  const isLong = singleLine.length > MAX_LENGTH || singleLine.length < text.length;
  return isLong ? `${singleLine.slice(0, MAX_LENGTH).trimEnd()}…` : singleLine;
}

/** Short progress lines for the agent's tool calls, with paths shown relative to the project. */
export function createToolActivity(projectRoot: string) {
  const root = trimTrailingSlashes(normalize(projectRoot));

  function relative(path: string) {
    const normalized = normalize(path);
    const prefix = `${root}/`;
    const lowered = normalized.toLowerCase();
    const isInsideRoot = root.length > 0 && lowered.startsWith(prefix.toLowerCase());
    if (isInsideRoot) {
      return normalized.slice(prefix.length);
    }

    return lowered === root.toLowerCase() ? "the project" : normalized;
  }
  function reading(path: string | undefined) {
    return path === undefined ? "Reading a file" : `Reading ${relative(path)}`;
  }

  function searching(pattern: string | undefined) {
    return pattern === undefined ? "Searching" : searchProgress(shorten(pattern));
  }

  function listing(target: string | undefined) {
    return target === undefined ? "Listing files" : `Listing ${shorten(relative(target))}`;
  }

  function running(command: string) {
    return `Running ${shorten(command.trim())}`;
  }

  function using(tool: string) {
    return `Using ${tool}`;
  }

  function describe({
    tool,
    input,
    vocabulary
  }: {
    tool: string;
    input: JsonObject | undefined;
    vocabulary: ToolVocabulary;
  }) {
    const use = Object.hasOwn(vocabulary, tool) ? vocabulary[tool] : undefined;
    if (use === undefined) {
      return using(tool);
    }

    const target = firstString({
      input,
      names: use.targetNames
    });
    switch (use.action) {
      case ToolAction.READ:
        return reading(target);
      case ToolAction.SEARCH:
        return searching(target);
      case ToolAction.LIST:
        return listing(target);
      case ToolAction.RUN:
        return running(target ?? "");
    }
  }

  return {
    /** The signals for a tool call: it ends the current message and shows a progress line. */
    toolCall: ({
      tool,
      input,
      vocabulary
    }: {
      tool: string;
      input: JsonObject | undefined;
      vocabulary: ToolVocabulary;
    }) =>
      [
        { kind: StreamSignalKind.BLOCK_END },
        {
          kind: StreamSignalKind.PROGRESS,
          text: describe({
            tool,
            input,
            vocabulary
          })
        }
      ] satisfies readonly StreamSignal[],
    describe,
    reading,
    searching,
    listing,
    running,
    using,
    relative
  } as const;
}

/** The progress lines made by `createToolActivity`. */
export type ToolActivity = ReturnType<typeof createToolActivity>;
