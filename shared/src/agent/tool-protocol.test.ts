import { describe, expect, it } from "vitest";

import { lineRange, projectPath } from "@/shared/src/walkthrough/index.ts";

import type { ToolCall, ToolRequest } from "./tool-protocol.ts";
import { OPEN_END_LINE, readToolRequest, toolPreamble } from "./tool-protocol.ts";

type Calls = Extract<ToolRequest, { readonly kind: "calls" }>;

function path(text: string) {
  const parsed = projectPath(text);
  if (parsed === undefined) {
    throw new Error(`bad test path ${text}`);
  }

  return parsed;
}

function range({ start, end }: { start: number; end: number }) {
  const parsed = lineRange({
    start,
    end
  });
  if (parsed === undefined) {
    throw new Error("bad test range");
  }

  return parsed;
}

function calls(reply: string) {
  const request = readToolRequest(reply);
  if (request.kind !== "calls") {
    throw new Error(`Expected calls, got ${request.kind}`);
  }

  return request;
}

describe("tool protocol", () => {
  it("reads list, read and grep calls from a tools block", () => {
    const reply = [
      "Let me look around.",
      "",
      "```tools",
      '[{"tool":"list","path":"."},{"tool":"read","path":"src/Main.kt","startLine":3,"endLine":9},',
      ' {"tool":"grep","pattern":"fun main","glob":"*.kt"},{"tool":"list","path":"src/"}]',
      "```"
    ].join("\n");
    const request = calls(reply);
    const expected: ToolCall[] = [
      {
        kind: "list",
        directory: undefined
      },
      {
        kind: "read",
        path: path("src/Main.kt"),
        lines: range({
          start: 3,
          end: 9
        })
      },
      {
        kind: "search",
        pattern: "fun main",
        glob: "*.kt"
      },
      {
        kind: "list",
        directory: path("src")
      }
    ];
    expect(request.calls).toEqual(expected);
    expect(request.prose).toBe("Let me look around.");
    expect(request.rejected).toEqual([]);
  });

  it("gives a whole-file read no range and an open one runs to the end", () => {
    const reply = '```tools\n[{"tool":"read","path":"a.kt"},{"tool":"read","path":"b.kt","startLine":40}]\n```';
    expect(calls(reply).calls).toEqual([
      {
        kind: "read",
        path: path("a.kt"),
        lines: undefined
      },
      {
        kind: "read",
        path: path("b.kt"),
        lines: range({
          start: 40,
          end: OPEN_END_LINE
        })
      }
    ]);
  });

  it("rejects paths that leave the project and unknown tools", () => {
    const reply =
      '```tools\n[{"tool":"read","path":"../secret"},{"tool":"read","path":"C:/Windows/win.ini"},' +
      '{"tool":"read","path":"/etc/passwd"},{"tool":"write","path":"a.kt"},{"tool":"read","path":"ok.kt"}]\n```';
    const request = calls(reply);
    expect(request.calls).toEqual([
      {
        kind: "read",
        path: path("ok.kt"),
        lines: undefined
      }
    ]);
    expect(request.rejected).toHaveLength(4);
  });

  it("rejects calls that break the schema", () => {
    const request = calls('```tools\n[{"tool":"grep"},{"tool":"read","startLine":0,"path":"a"},7]\n```');
    expect(request.calls).toEqual([]);
    expect(request.rejected).toEqual(['{"tool":"grep"}', '{"tool":"read","startLine":0,"path":"a"}', "7"]);
  });

  it("works for a single call object without an array", () => {
    expect(calls('```tools\n{"tool":"grep","pattern":"x"}\n```').calls).toEqual([
      {
        kind: "search",
        pattern: "x",
        glob: undefined
      }
    ]);
  });

  it("treats a reply with a walkthrough block or no tools block as the answer", () => {
    const walkthrough = 'Done.\n\n```tools\n[]\n```\n\n```walkthrough\n{"steps":[]}\n```';
    expect(readToolRequest(walkthrough)).toEqual({
      kind: "answer",
      text: walkthrough
    });
    expect(readToolRequest("Just prose.")).toEqual({
      kind: "answer",
      text: "Just prose."
    });
  });

  it("names the block tag and the round budget in the preamble", () => {
    const preamble = toolPreamble(4);
    expect(preamble).toContain("```tools");
    expect(preamble).toContain("at most 4 replies");
  });
});
