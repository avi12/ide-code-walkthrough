import { describe, expect, it } from "vitest";

import { VOICE_STATES } from "@/shared/src/protocol/views.ts";
import type { CaptionView } from "@/shared/src/protocol/views.ts";

import { appendCaption, closeCaptions, MAX_CAPTIONS } from "./captions.ts";
import { toolCallId } from "./live-types.ts";
import type { FunctionCall } from "./server-messages.ts";
import { isVoiceActive } from "./voice-status.ts";
import { readToolCall, VOICE_TOOLS, voiceToolByName } from "./voice-tools.ts";
import type { VoiceCommand } from "./voice-tools.ts";

describe("captions", () => {
  const say = (captions: readonly CaptionView[], speaker: CaptionView["speaker"], parts: readonly string[]) =>
    parts.reduce((result, text) => appendCaption(result, speaker, text), captions);

  it("joins the fragments of one speaker into one line", () => {
    expect(say([], "GEMINI", [" Hello", " there"])).toEqual([
      {
        speaker: "GEMINI",
        text: "Hello there",
        isOpen: true
      }
    ]);
  });

  it("starts a new line when the other one speaks", () => {
    const both = say(say([], "GEMINI", ["Hi"]), "USER", ["Hey"]);
    expect(both.map(caption => caption.text)).toEqual(["Hi", "Hey"]);
    expect(both[0]?.isOpen).toBe(false);
  });

  it("starts a new line after the turn ends, and keeps only the latest lines", () => {
    const captions = Array.from({ length: 20 }, (_, index) => `line ${index}`).reduce<readonly CaptionView[]>(
      (result, text) => closeCaptions(appendCaption(result, "GEMINI", text)),
      []
    );
    expect(captions).toHaveLength(MAX_CAPTIONS);
    expect(captions.at(-1)?.text).toBe("line 19");
  });
});

describe("voice tools", () => {
  const call = (name: string, args: Record<string, unknown> = {}): FunctionCall => ({
    id: toolCallId("c"),
    name,
    args
  });

  const command = (functionCall: FunctionCall): VoiceCommand => {
    const reading = readToolCall(functionCall);
    if (reading.kind !== "command") {
      throw new Error(`Expected a command, got ${JSON.stringify(reading)}`);
    }

    return reading.command;
  };

  it("reads every tool into its command", () => {
    expect(command(call("walk_through", { question: " How does login work? " }))).toEqual({
      kind: "walkThrough",
      question: "How does login work?"
    });
    expect(command(call("next_step"))).toEqual({ kind: "nextStep" });
    expect(command(call("previous_step"))).toEqual({ kind: "previousStep" });
    expect(command(call("stop"))).toEqual({ kind: "stop" });
    expect(command(call("end_voice_session"))).toEqual({ kind: "endVoiceSession" });
  });

  it("go to step counts from one for the user and from zero for the cursor", () => {
    expect(command(call("go_to_step", { step_number: 3 }))).toEqual({
      kind: "goToStep",
      stepIndex: 2
    });
    expect(command(call("go_to_step", { step_number: 1.0 }))).toEqual({
      kind: "goToStep",
      stepIndex: 0
    });
    for (const bad of [0, 2.5, "two"]) {
      expect(readToolCall(call("go_to_step", { step_number: bad })).kind).toBe("invalid");
    }
  });

  it("reply goes to PADE only when Gemini says so", () => {
    expect(command(call("reply", { text: "Why?" }))).toEqual({
      kind: "reply",
      text: "Why?",
      isToPade: false
    });
    expect(
      command(
        call("reply", {
          text: "Why?",
          to_pade: true
        })
      )
    ).toEqual({
      kind: "reply",
      text: "Why?",
      isToPade: true
    });
  });

  it("explains a call it cannot run", () => {
    expect(readToolCall(call("format_disk"))).toMatchObject({
      kind: "invalid",
      reason: expect.stringContaining("format_disk")
    });
    expect(readToolCall(call("walk_through", { question: "  " }))).toMatchObject({
      kind: "invalid",
      reason: expect.stringContaining("question")
    });
  });

  it("declares one function per tool", () => {
    expect(new Set(VOICE_TOOLS.map(tool => tool.name)).size).toBe(VOICE_TOOLS.length);
    expect(VOICE_TOOLS.every(tool => voiceToolByName(tool.name) === tool)).toBe(true);
    expect(VOICE_TOOLS.every(tool => tool.description.trim() !== "")).toBe(true);
  });

  it("the voice states that are a running conversation", () => {
    expect(VOICE_STATES.filter(isVoiceActive)).toEqual(["CONNECTING", "LISTENING", "SPEAKING"]);
  });
});
