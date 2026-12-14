// The text tool protocol for a chat model that cannot read files itself: the model replies with a fenced `tools`
// block of JSON calls, the host runs them, and the results come back in the next message.

import type { z } from "zod";

import type { LineRange, ProjectPath } from "@/shared/src/model.ts";
import { toolCallSchema } from "@/shared/src/walkthrough/contracts/agent-blocks.ts";
import {
  findFencedBlocks,
  lineRange as lineRangeOrUndefined,
  projectPath,
  splitLines
} from "@/shared/src/walkthrough/index.ts";
import { jsonObjectSchema } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

import { lenientFirstJson } from "./json.ts";

/** The `tool` a reply's JSON names. */
const ToolName = {
  LIST: "list",
  READ: "read",
  GREP: "grep"
} as const;

export const ToolCallKind = {
  LIST: "list",
  READ: "read",
  SEARCH: "search"
} as const;

/** A read-only request a chat model makes of the project. */
export type ToolCall =
  | {
      readonly kind: typeof ToolCallKind.LIST;
      readonly directory: ProjectPath | undefined;
    }
  | {
      readonly kind: typeof ToolCallKind.READ;
      readonly path: ProjectPath;
      readonly lines: LineRange | undefined;
    }
  | {
      readonly kind: typeof ToolCallKind.SEARCH;
      readonly pattern: string;
      readonly glob: string | undefined;
    };

/** What a tool call showed the model, and the progress line for the chat. */
export interface ToolResult {
  readonly call: ToolCall;
  readonly progress: string;
  readonly text: string;
}

export const ToolRequestKind = {
  CALLS: "calls",
  ANSWER: "answer"
} as const;

/** What a reply asks for: the tools it called (with any it called wrongly), or its answer. */
export type ToolRequest =
  | {
      readonly kind: typeof ToolRequestKind.CALLS;
      readonly calls: readonly ToolCall[];
      readonly rejected: readonly string[];
      readonly prose: string;
    }
  | {
      readonly kind: typeof ToolRequestKind.ANSWER;
      readonly text: string;
    };

/** An open-ended read runs to the end of the file; the reader caps the length. */
export const OPEN_END_LINE = 2_147_483_647;

export const TOOLS_BLOCK_TAG = "tools";
export const WALKTHROUGH_BLOCK_TAG = "walkthrough";

const ROOT_NAMES: readonly string[] = ["", ".", "./"];
const CALL_OPENERS: readonly string[] = ["[", "{"];

export function toolPreamble(maxRounds: number) {
  return [
    "## Your tools",
    "You cannot open the project's files yourself, but this conversation can do it for you. To look at the project,",
    `reply with ONLY one fenced code block tagged \`${TOOLS_BLOCK_TAG}\` that holds a JSON array of calls, and nothing else.`,
    "The results come back in the next message. The calls:",
    "",
    `\`\`\`${TOOLS_BLOCK_TAG}`,
    "[",
    '  {"tool": "list", "path": "."},',
    '  {"tool": "read", "path": "src/app/Main.kt", "startLine": 1, "endLine": 200},',
    '  {"tool": "grep", "pattern": "fun main", "glob": "*.kt"}',
    "]",
    "```",
    "",
    "- `list` shows a folder's files and subfolders; `.` is the project root.",
    "- `read` shows a file's lines, each prefixed with its line number; `startLine` and `endLine` are optional.",
    "- `grep` searches file contents with a regular expression; `glob` is optional and narrows the files.",
    "- Paths are relative to the project root, with forward slashes.",
    `- Ask for several calls at once: you have at most ${maxRounds} replies in all, including the answer.`,
    `- When you know enough, answer in the format below, with no \`${TOOLS_BLOCK_TAG}\` block.`
  ].join("\n");
}

type WireCall = z.infer<typeof toolCallSchema>;

function entries(content: string) {
  const value = lenientFirstJson({
    content,
    openers: CALL_OPENERS
  });
  if (Array.isArray(value)) {
    return value;
  }

  return (jsonObjectSchema.safeParse(value).success ? [value] : []) satisfies unknown[];
}

/** The root for no path or `.`; undefined when the path is not one the project may show. */
function listing(path: string | undefined) {
  const trimmed = path?.trim() ?? "";
  if (ROOT_NAMES.includes(trimmed)) {
    return {
      kind: ToolCallKind.LIST,
      directory: undefined
    } satisfies ToolCall | undefined;
  }

  const directory = projectPath(trimmed.replace(/\/+$/, ""));
  return (
    directory === undefined
      ? undefined
      : {
          kind: ToolCallKind.LIST,
          directory
        }
  ) satisfies ToolCall | undefined;
}

/** Undefined when neither end is given; an open end runs to the end of the file (the reader caps the length). */
function lineRange({ startLine: start, endLine: end }: WireCall) {
  if (start === undefined && end === undefined) {
    return undefined;
  }

  const first = Math.max(1, start ?? 1);
  return lineRangeOrUndefined({
    start: first,
    end: Math.max(first, end ?? OPEN_END_LINE)
  });
}

function toCall(wire: WireCall) {
  const { path } = wire;
  switch (wire.tool) {
    case ToolName.LIST:
      return listing(path);
    case ToolName.READ: {
      const readPath = path === undefined ? undefined : projectPath(path);
      return (
        readPath === undefined
          ? undefined
          : {
              kind: ToolCallKind.READ,
              path: readPath,
              lines: lineRange(wire)
            }
      ) satisfies ToolCall | undefined;
    }
    case ToolName.GREP: {
      const glob = wire.glob?.trim();
      return {
        kind: ToolCallKind.SEARCH,
        pattern: wire.pattern,
        glob: glob === "" ? undefined : glob
      } satisfies ToolCall | undefined;
    }
  }
}

/** A reply with a walkthrough block is an answer even if it also called tools; so is one with no `tools` block. */
export function readToolRequest(reply: string) {
  const lines = splitLines(reply);
  const blocks = findFencedBlocks(lines);
  const isWalkthrough = blocks.some(block => block.tag.toLowerCase() === WALKTHROUGH_BLOCK_TAG);
  const toolBlocks = blocks.filter(block => block.tag.toLowerCase() === TOOLS_BLOCK_TAG);
  if (isWalkthrough || toolBlocks.length === 0) {
    return {
      kind: ToolRequestKind.ANSWER,
      text: reply
    } satisfies ToolRequest;
  }

  const items = toolBlocks.flatMap(block => entries(block.content));
  const parsed = items.map(item => {
    const wire = toolCallSchema.safeParse(item).data;
    return {
      item,
      call: wire === undefined ? undefined : toCall(wire)
    };
  });
  const calls = parsed.flatMap(({ call }) => (call === undefined ? [] : [call]));
  const rejected = parsed.filter(({ call }) => call === undefined).map(({ item }) => JSON.stringify(item));
  const prose = lines
    .filter((_, index) => !toolBlocks.some(block => index >= block.firstLine && index < block.endLine))
    .join("\n")
    .trim();
  return {
    kind: ToolRequestKind.CALLS,
    calls,
    rejected,
    prose
  } satisfies ToolRequest;
}
