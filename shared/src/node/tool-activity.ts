import type { StreamSignal } from "@/shared/src/agent/run-transcript.ts";

import type { JsonObject } from "./json-lines.ts";
import { stringOf } from "./json-lines.ts";

export type ToolAction = "read" | "search" | "list" | "run";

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
export class ToolActivity {
  private readonly root: string;

  constructor(projectRoot: string) {
    this.root = trimTrailingSlashes(normalize(projectRoot));
  }

  /** The signals for a tool call: it ends the current message and shows a progress line. */
  toolCall({ tool, input, vocabulary }: { tool: string; input: JsonObject | undefined; vocabulary: ToolVocabulary }) {
    return [
      { kind: "block-end" },
      {
        kind: "progress",
        text: this.describe({
          tool,
          input,
          vocabulary
        })
      }
    ] satisfies readonly StreamSignal[];
  }

  describe({ tool, input, vocabulary }: { tool: string; input: JsonObject | undefined; vocabulary: ToolVocabulary }) {
    const use = Object.hasOwn(vocabulary, tool) ? vocabulary[tool] : undefined;
    if (use === undefined) {
      return this.using(tool);
    }

    const target = firstString({
      input,
      names: use.targetNames
    });
    switch (use.action) {
      case "read":
        return this.reading(target);
      case "search":
        return this.searching(target);
      case "list":
        return this.listing(target);
      case "run":
        return this.running(target ?? "");
    }
  }

  reading(path: string | undefined) {
    return path === undefined ? "Reading a file" : `Reading ${this.relative(path)}`;
  }

  searching(pattern: string | undefined) {
    return pattern === undefined ? "Searching" : `Searching for ${shorten(pattern)}`;
  }

  listing(target: string | undefined) {
    return target === undefined ? "Listing files" : `Listing ${shorten(this.relative(target))}`;
  }

  running(command: string) {
    return `Running ${shorten(command.trim())}`;
  }

  using(tool: string) {
    return `Using ${tool}`;
  }

  relative(path: string) {
    const normalized = normalize(path);
    const prefix = `${this.root}/`;
    const lowered = normalized.toLowerCase();
    const isInsideRoot = this.root.length > 0 && lowered.startsWith(prefix.toLowerCase());
    if (isInsideRoot) {
      return normalized.slice(prefix.length);
    }

    return lowered === this.root.toLowerCase() ? "the project" : normalized;
  }
}
