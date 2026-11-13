import type { StreamSignal } from "@/shared/src/agent/run-transcript.ts";

import type { JsonObject } from "./json-lines.ts";
import { stringOf } from "./json-lines.ts";

export type ToolAction = "read" | "search" | "list" | "run";

/** One CLI's name for a tool: what it does, and the input members that may hold its target, in order. */
export interface ToolUse {
  readonly action: ToolAction;
  readonly targetNames: readonly string[];
}

export const toolUse = (action: ToolAction, ...targetNames: readonly string[]): ToolUse => ({
  action,
  targetNames
});

export type ToolVocabulary = Readonly<Record<string, ToolUse>>;

const MAX_LENGTH = 80;

const normalize = (path: string): string => path.trim().replaceAll("\\", "/");

const trimTrailingSlashes = (path: string): string => path.replace(/\/+$/, "");

const firstString = (input: JsonObject | undefined, names: readonly string[]): string | undefined => {
  if (input === undefined) {
    return undefined;
  }

  for (const name of names) {
    const value = stringOf(input, name);
    if (value !== undefined) {
      return value;
    }
  }
  return undefined;
};

const shorten = (text: string): string => {
  const singleLine = text.split(/\r\n|\n|\r/)[0] ?? "";
  const isLong = singleLine.length > MAX_LENGTH || singleLine.length < text.length;
  return isLong ? `${singleLine.slice(0, MAX_LENGTH).trimEnd()}…` : singleLine;
};

/** Short progress lines for the agent's tool calls, with paths shown relative to the project. */
export class ToolActivity {
  private readonly root: string;

  constructor(projectRoot: string) {
    this.root = trimTrailingSlashes(normalize(projectRoot));
  }

  /** The signals for a tool call: it ends the current message and shows a progress line. */
  toolCall(tool: string, input: JsonObject | undefined, vocabulary: ToolVocabulary): readonly StreamSignal[] {
    return [
      { kind: "block-end" },
      {
        kind: "progress",
        text: this.describe(tool, input, vocabulary)
      }
    ];
  }

  describe(tool: string, input: JsonObject | undefined, vocabulary: ToolVocabulary): string {
    const use = Object.hasOwn(vocabulary, tool) ? vocabulary[tool] : undefined;
    if (use === undefined) {
      return this.using(tool);
    }

    const target = firstString(input, use.targetNames);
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

  reading(path: string | undefined): string {
    return path === undefined ? "Reading a file" : `Reading ${this.relative(path)}`;
  }

  searching(pattern: string | undefined): string {
    return pattern === undefined ? "Searching" : `Searching for ${shorten(pattern)}`;
  }

  listing(target: string | undefined): string {
    return target === undefined ? "Listing files" : `Listing ${shorten(this.relative(target))}`;
  }

  running(command: string): string {
    return `Running ${shorten(command.trim())}`;
  }

  using(tool: string): string {
    return `Using ${tool}`;
  }

  relative(path: string): string {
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
