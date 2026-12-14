import { describe, expect, it } from "vitest";

import { parseMarkdown } from "./markdown.ts";

describe("parseMarkdown", () => {
  it("turns raw HTML into plain text, never markup", () => {
    const [block] = parseMarkdown("<img src=x onerror=alert(1)>");
    expect(block).toEqual({
      kind: "paragraph",
      children: [
        {
          kind: "text",
          text: expect.stringContaining("<img")
        }
      ]
    });
  });

  it("keeps web links and flattens other schemes to their text", () => {
    const [block] = parseMarkdown("[ok](https://a.dev) [bad](javascript:alert(1))");
    expect(block).toMatchObject({
      kind: "paragraph",
      children: [
        {
          kind: "link",
          href: "https://a.dev",
          children: [
            {
              kind: "text",
              text: "ok"
            }
          ]
        },
        {
          kind: "text",
          text: " "
        },
        {
          kind: "text",
          text: "bad"
        }
      ]
    });
  });

  it("finds mermaid fences and plain code fences", () => {
    const blocks = parseMarkdown("```mermaid\ngraph TD\nA-->B\n```\n\n```ts\nconst a = 1;\n```");
    expect(blocks).toEqual([
      {
        kind: "mermaid",
        source: "graph TD\nA-->B"
      },
      {
        kind: "code",
        text: "const a = 1;"
      }
    ]);
  });

  it("reads lists, tables and emphasis", () => {
    const blocks = parseMarkdown("1. **one**\n2. two\n\n| a | b |\n|---|---|\n| 1 | 2 |");
    expect(blocks[0]).toMatchObject({
      kind: "list",
      start: 1
    });
    expect(blocks[1]).toMatchObject({ kind: "table" });
  });

  it("copes with half-streamed text", () => {
    expect(() => parseMarkdown("**bold, then `code and a [lin")).not.toThrow();
  });
});
