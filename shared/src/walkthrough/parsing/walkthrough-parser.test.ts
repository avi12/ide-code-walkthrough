import { describe, expect, it } from "vitest";

import type { WalkthroughStep } from "@/shared/src/model.ts";
import { lineRange, projectPath } from "@/shared/src/walkthrough/model/brands.ts";
import { validateJson } from "@/shared/src/walkthrough/model/schemas.ts";
import { areaName } from "@/shared/src/walkthrough/tracking/area.ts";

import { findFencedBlocks, splitLines } from "./fenced-blocks.ts";
import { parseAnswer } from "./walkthrough-parser.ts";
import { BLOCK_TAG, followUpPrompt, questionPrompt } from "./walkthrough-prompt.ts";

const step =
  '{"file":"src/Main.kt","startLine":3,"endLine":9,"title":"Entry","explanation":"Starts **here**.",' +
  '"narration":"The app starts here."}';

function answer({ block, fence = "```walkthrough" }: { block: string; fence?: string }) {
  return `The big picture.\n\n${fence}\n${block}\n\`\`\`\n`;
}

function stepsOf(text: string) {
  return parseAnswer(text).walkthrough?.steps;
}

describe("parseAnswer", () => {
  it("parses a full walkthrough and keeps the prose without the block", () => {
    const json =
      `{"title":"How it works","summary":"In short.","steps":[${step},` +
      '{"file":"src/Api.kt","startLine":10,"endLine":12,"title":"Api","explanation":"Calls out.",' +
      '"mermaid":"sequenceDiagram\\n  A->>B: hi","narration":"Then it calls the server."}]}';
    const parsed = parseAnswer(answer({ block: json }));
    expect(parsed.prose).toBe("The big picture.");
    const walkthrough = parsed.walkthrough;
    expect(walkthrough?.title).toBe("How it works");
    expect(walkthrough?.summary).toBe("In short.");
    expect(walkthrough?.steps.length).toBe(2);
    const first = walkthrough?.steps[0];
    expect(first?.file).toBe(projectPath("src/Main.kt"));
    expect(first?.lines).toEqual(
      lineRange({
        start: 3,
        end: 9
      })
    );
    expect(first?.explanation).toBe("Starts **here**.");
    expect(first?.mermaid).toBeUndefined();
    expect(first?.narration).toBe("The app starts here.");
    expect(walkthrough?.steps[1]?.mermaid).toBe("sequenceDiagram\n  A->>B: hi");
  });

  it("text without a block is all prose", () => {
    expect(parseAnswer("  Just an answer.  ")).toEqual({
      prose: "Just an answer.",
      walkthrough: undefined
    });
  });

  it("invalid json leaves the text untouched", () => {
    const text = answer({ block: "{not json at all" });
    const parsed = parseAnswer(text);
    expect(parsed.walkthrough).toBeUndefined();
    expect(parsed.prose).toBe(text.trim());
  });

  it("untagged or json fence with steps is accepted", () => {
    expect(
      parseAnswer(
        answer({
          block: `{"steps":[${step}]}`,
          fence: "```"
        })
      ).walkthrough
    ).toBeDefined();
    expect(
      parseAnswer(
        answer({
          block: `{"steps":[${step}]}`,
          fence: "```json"
        })
      ).walkthrough
    ).toBeDefined();
  });

  it("untagged fence without steps is ignored", () => {
    const text = "Look:\n```\nval x = 1\n```";
    expect(parseAnswer(text)).toEqual({
      prose: text,
      walkthrough: undefined
    });
  });

  it("tagged block wins over an earlier code block, and prose keeps the code block", () => {
    const text = `Example:\n\`\`\`kotlin\nfun a() = 1\n\`\`\`\n\n\`\`\`walkthrough\n{"steps":[${step}]}\n\`\`\``;
    const parsed = parseAnswer(text);
    expect(parsed.walkthrough).toBeDefined();
    expect(parsed.prose).toBe("Example:\n```kotlin\nfun a() = 1\n```");
  });

  it("trailing junk after the json and text after the fence are tolerated", () => {
    const text = `Intro\n\`\`\`walkthrough\nHere you go: {"steps":[${step}]} // done\n\`\`\`\nThat is all.`;
    const parsed = parseAnswer(text);
    expect(parsed.walkthrough?.steps.length).toBe(1);
    expect(parsed.prose).toBe("Intro\nThat is all.");
  });

  it("missing closing fence still parses", () => {
    const parsed = parseAnswer(`Intro\n\`\`\`walkthrough\n{"steps":[${step}]}`);
    expect(parsed.walkthrough?.steps.length).toBe(1);
    expect(parsed.prose).toBe("Intro");
  });

  it("a raw fence line inside a string does not cut the json short", () => {
    const explanation = "See:\\n```\\ncode\\n```";
    const raw = step.replace("Starts **here**.", explanation.replaceAll("\\n", "\n"));
    const parsed = parseAnswer(`Intro\n\`\`\`walkthrough\n{"steps":[${raw}]}\n\`\`\``);
    expect(parsed.walkthrough?.steps[0]?.explanation).toBe("See:\n```\ncode\n```");
    expect(parsed.prose).toBe("Intro");
  });

  it("crlf line endings and tilde fences work", () => {
    const text = `Intro\r\n~~~walkthrough\r\n{"steps":[${step}]}\r\n~~~\r\n`;
    expect(stepsOf(text)?.length).toBe(1);
  });

  it("invalid steps are dropped, valid ones kept", () => {
    const bad = [
      '{"file":"a.kt","startLine":0,"endLine":2,"title":"t","explanation":"e"}',
      '{"file":"a.kt","startLine":5,"endLine":2,"title":"t","explanation":"e"}',
      '{"file":"a.kt","startLine":1.5,"title":"t","explanation":"e"}',
      '{"file":"","startLine":1,"title":"t","explanation":"e"}',
      '{"file":"C:/abs/a.kt","startLine":1,"title":"t","explanation":"e"}',
      '{"file":"/abs/a.kt","startLine":1,"title":"t","explanation":"e"}',
      '{"file":"../up.kt","startLine":1,"title":"t","explanation":"e"}',
      '{"file":"a.kt","startLine":1,"explanation":"e"}',
      '{"file":"a.kt","startLine":1,"title":"t"}',
      '{"startLine":1,"title":"t","explanation":"e"}',
      '"not an object"'
    ];
    const json = `{"title":"T","steps":[${bad.join(",")},${step}]}`;
    expect(stepsOf(answer({ block: json }))?.map(each => each.file)).toEqual([projectPath("src/Main.kt")]);
  });

  it("no valid step means no walkthrough", () => {
    expect(parseAnswer(answer({ block: '{"title":"T","steps":[{"file":"a.kt"}]}' })).walkthrough).toBeUndefined();
    expect(parseAnswer(answer({ block: '{"title":"T"}' })).walkthrough).toBeUndefined();
  });

  it("lenient values are normalized", () => {
    const json =
      '{"steps":[{"file":".\\\\src\\\\win\\\\File.kt","startLine":4,"endLine":7.0,"title":" T ",' +
      '"explanation":"E","mermaid":"```mermaid\\nflowchart LR\\n  A-->B\\n```","narration":"  "}]}';
    const parsed = stepsOf(answer({ block: json }))?.[0];
    expect(parsed?.file).toBe("src/win/File.kt");
    expect(parsed?.lines).toEqual(
      lineRange({
        start: 4,
        end: 7
      })
    );
    expect(parsed?.title).toBe("T");
    expect(parsed?.mermaid).toBe("flowchart LR\n  A-->B");
    expect(parsed?.narration).toBe("T");
  });

  it("a block that breaks the schema as a whole is prose", () => {
    for (const block of ['{"title":"T","steps":{"file":"a.kt"}}', `{"title":7,"steps":[${step}]}`]) {
      const parsed = parseAnswer(answer({ block }));
      expect(parsed.walkthrough, block).toBeUndefined();
      expect(parsed.prose.includes(block), block).toBe(true);
    }
  });

  it("the example in the prompt matches the schema", () => {
    const prompt = questionPrompt("How does it start?");
    const example = findFencedBlocks(splitLines(prompt)).filter(block => block.tag === BLOCK_TAG);
    expect(example.length).toBe(1);
    expect(
      validateJson({
        name: "walkthrough",
        json: example[0]?.content ?? ""
      }).kind
    ).toBe("valid");
    expect(parseAnswer(prompt).walkthrough).toBeDefined();
  });

  it("missing end line means a one-line range, missing title means the default", () => {
    const walkthrough = parseAnswer(
      answer({ block: '{"steps":[{"file":"a.kt","startLine":8,"title":"t","explanation":"e"}]}' })
    ).walkthrough;
    expect(walkthrough?.steps[0]?.lines).toEqual(
      lineRange({
        start: 8,
        end: 8
      })
    );
    expect(walkthrough?.title).toBe("Walkthrough");
    expect(walkthrough?.summary).toBe("");
  });

  it("the last walkthrough block wins", () => {
    const first = `{"title":"First","steps":[${step}]}`;
    const second = `{"title":"Second","steps":[${step}]}`;
    const text = `\`\`\`walkthrough\n${first}\n\`\`\`\nMiddle\n\`\`\`walkthrough\n${second}\n\`\`\``;
    const parsed = parseAnswer(text);
    expect(parsed.walkthrough?.title).toBe("Second");
    expect(parsed.prose).toBe(`\`\`\`walkthrough\n${first}\n\`\`\`\nMiddle`);
  });

  it("focus ranges are kept when they sit inside the step and dropped when they do not", () => {
    const json =
      '{"title":"T","steps":[{"file":"a.kt","startLine":10,"endLine":30,"title":"S","explanation":"E",' +
      '"focus":[{"startLine":12,"endLine":15},{"startLine":2,"endLine":4},{"startLine":20,"endLine":40},' +
      '{"startLine":25,"endLine":28}]}]}';
    const parsed = stepsOf(`\`\`\`walkthrough\n${json}\n\`\`\``)?.[0];
    expect(parsed?.focus).toEqual([
      lineRange({
        start: 12,
        end: 15
      }),
      lineRange({
        start: 25,
        end: 28
      })
    ]);
  });

  it("the area is the agent's, else inferred from the path", () => {
    const named = '{"file":"a/b.kt","startLine":1,"title":"t","explanation":"e","area":"Main world"}';
    const bare = '{"file":"backend/api/Router.kt","startLine":1,"title":"t","explanation":"e"}';
    const steps = stepsOf(answer({ block: `{"steps":[${named},${bare}]}` }));
    expect(steps?.map(each => each.area)).toEqual([areaName("Main world"), areaName("Backend")]);
  });
});

describe("prompts", () => {
  it("question asks for an entry-point trace, read-only, ending in the block", () => {
    const prompt = questionPrompt("How does login work?");
    expect(prompt).toContain("read-only");
    expect(prompt).toContain("entry point");
    expect(prompt).toContain("```walkthrough");
    expect(prompt).toContain('"narration"');
    expect(prompt.endsWith("How does login work?")).toBe(true);
  });

  it("user text is kept verbatim, table pipes included", () => {
    const text = "| a | b |\n|---|---|";
    expect(questionPrompt(text).endsWith(text)).toBe(true);
  });

  it("follow-up names the step it replies about", () => {
    const file = projectPath("src/Auth.kt");
    const lines = lineRange({
      start: 4,
      end: 20
    });
    if (file === undefined || lines === undefined) {
      throw new Error("bad fixture");
    }

    const step: WalkthroughStep = {
      file,
      lines,
      title: "Token check",
      explanation: "e",
      mermaid: undefined,
      narration: "n",
      area: undefined,
      focus: []
    };
    const prompt = followUpPrompt({
      text: "Why twice?",
      step
    });
    expect(prompt).toContain('"Token check"');
    expect(prompt).toContain("src/Auth.kt");
    expect(prompt).toContain("lines 4-20");
    expect(prompt).toContain("Only when your answer walks");
    expect(
      followUpPrompt({
        text: "Why?",
        step: undefined
      })
    ).not.toContain("replying about");
  });

  it("the example in the prompt parses with the parser", () => {
    const prompt = questionPrompt("q");
    const example = prompt.split("## Answer format")[1]?.split("Rules for the block")[0] ?? "";
    expect(parseAnswer(example).walkthrough?.steps.length).toBe(1);
  });
});
