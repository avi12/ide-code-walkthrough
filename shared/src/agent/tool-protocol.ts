// The text tool protocol for a chat model that cannot read files itself: the model replies with a fenced `tools`
// block of JSON calls, the host runs them, and the results come back in the next message.
import type { LineRange, ProjectPath } from "@/shared/src/model.ts";
import type { JsonObject } from "@/shared/src/walkthrough/index.ts";
import {
  findFencedBlocks,
  isRecord,
  lineRange as lineRangeOrUndefined,
  projectPath,
  splitLines,
  validate,
  violationIndexUnder
} from "@/shared/src/walkthrough/index.ts";

import { lenientFirstJson } from "./json.ts";

/** A read-only request a chat model makes of the project. */
export type ToolCall =
  | {
      readonly kind: "list";
      readonly directory: ProjectPath | undefined;
    }
  | {
      readonly kind: "read";
      readonly path: ProjectPath;
      readonly lines: LineRange | undefined;
    }
  | {
      readonly kind: "search";
      readonly pattern: string;
      readonly glob: string | undefined;
    };

/** What a tool call showed the model, and the progress line for the chat. */
export interface ToolResult {
  readonly call: ToolCall;
  readonly progress: string;
  readonly text: string;
}

/** What a reply asks for: the tools it called (with any it called wrongly), or its answer. */
export type ToolRequest =
  | {
      readonly kind: "calls";
      readonly calls: readonly ToolCall[];
      readonly rejected: readonly string[];
      readonly prose: string;
    }
  | {
      readonly kind: "answer";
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

function stringField({ json, name }: { json: JsonObject; name: string }) {
  const value = json[name];
  return typeof value === "string" ? value : undefined;
}

function numberField({ json, name }: { json: JsonObject; name: string }) {
  const value = json[name];
  return typeof value === "number" ? value : undefined;
}

function entries(content: string) {
  const value = lenientFirstJson({
    content,
    openers: CALL_OPENERS
  });
  if (Array.isArray(value)) {
    return value;
  }

  return (isRecord(value) ? [value] : []) satisfies unknown[];
}

function rejectedIndexes(items: readonly unknown[]) {
  const result = validate({
    name: "tool-calls",
    value: items
  });
  if (result.kind === "valid") {
    return new Set();
  }

  const indexes = result.errors.map(error =>
    violationIndexUnder({
      error,
      prefix: ""
    })
  );
  return new Set(indexes.flatMap(index => index ?? []));
}

/** The root for no path or `.`; undefined when the path is not one the project may show. */
function listing(path: string | undefined) {
  const trimmed = path?.trim() ?? "";
  if (ROOT_NAMES.includes(trimmed)) {
    return {
      kind: "list",
      directory: undefined
    } satisfies ToolCall | undefined;
  }

  const directory = projectPath(trimmed.replace(/\/+$/, ""));
  return (
    directory === undefined
      ? undefined
      : {
          kind: "list",
          directory
        }
  ) satisfies ToolCall | undefined;
}

/** Undefined when neither end is given; an open end runs to the end of the file (the reader caps the length). */
function lineRange(json: JsonObject) {
  const start = numberField({
    json,
    name: "startLine"
  });
  const end = numberField({
    json,
    name: "endLine"
  });
  if (start === undefined && end === undefined) {
    return undefined;
  }

  const first = Math.max(1, start ?? 1);
  return lineRangeOrUndefined({
    start: first,
    end: Math.max(first, end ?? OPEN_END_LINE)
  });
}

function toCall(json: JsonObject) {
  const path = stringField({
    json,
    name: "path"
  });
  switch (
    stringField({
      json,
      name: "tool"
    })
  ) {
    case "list":
      return listing(path);
    case "read": {
      const readPath = path === undefined ? undefined : projectPath(path);
      return (
        readPath === undefined
          ? undefined
          : {
              kind: "read",
              path: readPath,
              lines: lineRange(json)
            }
      ) satisfies ToolCall | undefined;
    }
    case "grep": {
      const pattern = stringField({
        json,
        name: "pattern"
      });
      const glob = stringField({
        json,
        name: "glob"
      })?.trim();
      return (
        pattern === undefined
          ? undefined
          : {
              kind: "search",
              pattern,
              glob: glob === "" ? undefined : glob
            }
      ) satisfies ToolCall | undefined;
    }
    default:
      return undefined;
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
      kind: "answer",
      text: reply
    } satisfies ToolRequest;
  }

  const items = toolBlocks.flatMap(block => entries(block.content));
  const schemaRejected = rejectedIndexes(items);
  const parsed = items.map((item, index) => {
    const isCallCandidate = !schemaRejected.has(index) && isRecord(item);
    return {
      item,
      call: isCallCandidate ? toCall(item) : undefined
    };
  });
  const calls = parsed.flatMap(({ call }) => (call === undefined ? [] : [call]));
  const rejected = parsed.filter(({ call }) => call === undefined).map(({ item }) => JSON.stringify(item));
  const prose = lines
    .filter((_, index) => !toolBlocks.some(block => index >= block.firstLine && index < block.endLine))
    .join("\n")
    .trim();
  return {
    kind: "calls",
    calls,
    rejected,
    prose
  } satisfies ToolRequest;
}
