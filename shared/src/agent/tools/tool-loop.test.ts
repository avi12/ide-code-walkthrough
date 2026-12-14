import { describe, expect, it } from "vitest";

import { projectPath } from "@/shared/src/walkthrough/index.ts";

import type { ExploreStep } from "./tool-loop.ts";
import { createToolLoop, type ToolLoop } from "./tool-loop.ts";
import type { ToolCall } from "./tool-protocol.ts";

const READ = '```tools\n[{"tool":"read","path":"a.kt"}]\n```';

function explore({ loop, result }: { loop: ToolLoop; result: string }) {
  const step = loop.read(READ);
  if (step.kind !== "explore") {
    throw new Error(`Expected tool calls, got ${step.kind}`);
  }

  loop.record({
    step,
    results: step.calls.map(call => ({
      call,
      progress: "Reading a.kt",
      text: result
    }))
  });
}

describe("ToolLoop", () => {
  it("builds each prompt from the tools, the task and everything explored so far", () => {
    const loop = createToolLoop({
      task: "## The question\nHow?",
      maxRounds: 4
    });
    const first = loop.prompt();
    expect(first.startsWith("## Your tools")).toBe(true);
    expect(first.endsWith("## The question\nHow?")).toBe(true);
    explore({
      loop,
      result: "a.kt lines 1-1 of 1\n1| val x = 1"
    });
    const second = loop.prompt();
    expect(loop.round).toBe(2);
    expect(second).toContain("## Round 1: read a.kt\n### read a.kt\n```text\na.kt lines 1-1 of 1\n1| val x = 1\n```");
  });

  it("takes the tools away on the last round and a tool call then ends the loop", () => {
    const loop = createToolLoop({
      task: "task",
      maxRounds: 2
    });
    expect(loop.prompt()).not.toContain("last reply");
    explore({
      loop,
      result: "x"
    });
    expect(loop.prompt()).toContain("This is your last reply");
    expect(loop.read(READ)).toEqual({ kind: "out-of-rounds" });
    expect(loop.read("Here it is.")).toEqual({
      kind: "answer",
      text: "Here it is."
    });
  });

  it("leaves the oldest results out first when the prompt grows too long", () => {
    const loop = createToolLoop({
      task: "task",
      maxRounds: 6,
      maxPromptLength: 3_500
    });
    explore({
      loop,
      result: "first ".repeat(200)
    });
    explore({
      loop,
      result: "second ".repeat(200)
    });
    const prompt = loop.prompt();
    expect(prompt).toContain("## Round 1: read a.kt\n(Results left out to save space.)");
    expect(prompt).toContain("second second");
    expect(prompt).not.toContain("first first");
  });

  it("reports rejected calls back to the model", () => {
    const loop = createToolLoop({ task: "task" });
    const step = loop.read('```tools\n[{"tool":"read","path":"../x"}]\n```');
    if (step.kind !== "explore") {
      throw new Error("Expected explore");
    }

    loop.record({
      step,
      results: []
    });
    expect(loop.prompt()).toContain('- Not a valid call: {"tool":"read","path":"../x"}');
  });

  it("reads an empty tools block as the prose answer", () => {
    expect(createToolLoop({ task: "t" }).read("Fine.\n```tools\n[]\n```")).toEqual({
      kind: "answer",
      text: "Fine."
    });
  });

  it("labels the call", () => {
    const loop = createToolLoop({ task: "t" });
    const directory = projectPath("src");
    const call: ToolCall = {
      kind: "list",
      directory
    };
    const step: ExploreStep = {
      kind: "explore",
      calls: [call],
      rejected: [],
      prose: ""
    };
    loop.record({
      step,
      results: [
        {
          call,
          progress: "Listing src",
          text: "Main.kt"
        }
      ]
    });
    expect(loop.prompt()).toContain("## Round 1: list src");
  });

  it("needs two rounds at least", () => {
    expect(() =>
      createToolLoop({
        task: "t",
        maxRounds: 1
      })
    ).toThrow();
  });
});
