import type { StepCursor } from "@ide-code-walkthrough/shared";
import { toolCallId } from "@ide-code-walkthrough/shared/voice";
import type { FunctionCall } from "@ide-code-walkthrough/shared/voice";
import { describe, expect, it } from "vitest";

import { fakeWalkthrough, turnOf } from "./test-support.ts";
import { VoiceCommandRunner } from "./voice-command-runner.ts";

function setUp() {
  const walkthrough = fakeWalkthrough();
  const reported: (StepCursor | undefined)[] = [];
  let ended = 0;
  const runner = new VoiceCommandRunner(walkthrough, {
    onStepReported: cursor => reported.push(cursor),
    onEndRequested() {
      ended += 1;
    }
  });
  return {
    walkthrough,
    runner,
    reported,
    ended: () => ended
  };
}

function call({ name, args = {} }: { name: string; args?: Record<string, unknown> }) {
  return {
    id: toolCallId("c1"),
    name,
    args
  } satisfies FunctionCall;
}

describe("VoiceCommandRunner", () => {
  it("asks the agent for a walkthrough", () => {
    const { walkthrough, runner } = setUp();
    runner.run({
      kind: "walkThrough",
      question: "How?"
    });
    expect(walkthrough.asked).toEqual(["How?"]);
  });

  it("moves steps and reports the step it described", () => {
    const { walkthrough, runner, reported } = setUp();
    expect(runner.run({ kind: "nextStep" })).toContain("Router");
    expect(walkthrough.current.cursor?.stepIndex).toBe(1);
    expect(runner.run({ kind: "previousStep" })).toContain("Entry point");
    expect(
      runner.run({
        kind: "goToStep",
        stepIndex: 1
      })
    ).toContain("Router");
    expect(
      runner.run({
        kind: "goToStep",
        stepIndex: 9
      })
    ).toContain("There is no such step");
    expect(reported.map(cursor => cursor?.stepIndex)).toEqual([1, 0, 1, 1]);
    expect(reported[0]?.turn).toBe(turnOf(1));
  });

  it("sends a reply to the chat, and to PADE only when asked and linked", () => {
    const { walkthrough, runner } = setUp();
    runner.run({
      kind: "reply",
      text: "Why?",
      isToPade: true
    });
    walkthrough.canReplyToPade = true;
    runner.run({
      kind: "reply",
      text: "And?",
      isToPade: true
    });
    runner.run({
      kind: "reply",
      text: "So?",
      isToPade: false
    });
    expect(walkthrough.replies).toEqual([
      {
        text: "Why?",
        target: "CHAT"
      },
      {
        text: "And?",
        target: "PADE"
      },
      {
        text: "So?",
        target: "CHAT"
      }
    ]);
  });

  it("stops the agent and ends the session", () => {
    const { walkthrough, runner, ended } = setUp();
    runner.run({ kind: "stop" });
    runner.run({ kind: "endVoiceSession" });
    expect(walkthrough.cancelled).toBe(1);
    expect(ended()).toBe(1);
  });

  it("answers every call with its id and name, and says why an invalid one failed", () => {
    const { runner } = setUp();
    const response = JSON.parse(
      runner.respond([
        call({ name: "next_step" }),
        call({ name: "format_disk" }),
        call({
          name: "go_to_step",
          args: {}
        })
      ])
    ) as {
      toolResponse: {
        functionResponses: {
          id: string;
          name: string;
          response: { result: string };
        }[];
      };
    };
    const results = response.toolResponse.functionResponses;
    expect(results.map(item => item.name)).toEqual(["next_step", "format_disk", "go_to_step"]);
    expect(results.every(item => item.id === "c1")).toBe(true);
    expect(results[1]?.response.result).toContain("format_disk");
    expect(results[2]?.response.result).toContain("step_number");
  });
});
