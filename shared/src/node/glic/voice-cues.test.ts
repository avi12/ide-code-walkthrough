import { describe, expect, it } from "vitest";

import { briefFor, nudgeText } from "./brief.ts";
import type { BriefBase } from "./brief.ts";
import { CLIP_EVENTS } from "./protocol.ts";
import { ENGLISH, LIVE_LANGUAGES } from "./vocabulary.ts";
import type { VoiceCommand } from "./vocabulary.ts";
import { parseCues, VOICE_CUES } from "./voice-cues.ts";

const BASE: BriefBase = {
  role: "You are the voice.",
  style: "How you talk: briefly."
};

function reply({ text, isToPade }: { text: string; isToPade: boolean }) {
  return {
    kind: "reply",
    text,
    isToPade
  } satisfies VoiceCommand;
}

describe("parseCues", () => {
  it("reads every cue the brief teaches", () => {
    expect(parseCues("Starting a walkthrough: How does login work? It takes a minute or two.")).toEqual([
      {
        kind: "walkThrough",
        question: "How does login work?"
      }
    ]);
    expect(parseCues("Showing the next step. Here we parse the token.")).toEqual([{ kind: "nextStep" }]);
    expect(parseCues("Sure. Showing the previous step.")).toEqual([{ kind: "previousStep" }]);
    expect(parseCues("Showing step 3. This one routes.")).toEqual([
      {
        kind: "goToStep",
        stepIndex: 2
      }
    ]);
    expect(parseCues("Asking the coding agent: Why is the cache keyed by user?")).toEqual([
      reply({
        text: "Why is the cache keyed by user?",
        isToPade: false
      })
    ]);
    expect(parseCues("Sending to PADE: rename the helper.")).toEqual([
      reply({
        text: "rename the helper",
        isToPade: true
      })
    ]);
    expect(parseCues("Okay. Stopping the walkthrough.")).toEqual([{ kind: "stop" }]);
    expect(parseCues("Goodbye! Ending the voice session.")).toEqual([{ kind: "endVoiceSession" }]);
  });

  it("forgives case, spacing and how captions spell walkthrough", () => {
    expect(parseCues("starting a  walk-through on how the cache works.")).toEqual([
      {
        kind: "walkThrough",
        question: "how the cache works"
      }
    ]);
    expect(parseCues("STARTING A WALK THROUGH: auth")).toEqual([
      {
        kind: "walkThrough",
        question: "auth"
      }
    ]);
  });

  it("reads a step number said as a word and refuses step zero", () => {
    expect(parseCues("Showing step four.")).toEqual([
      {
        kind: "goToStep",
        stepIndex: 3
      }
    ]);
    expect(parseCues("Showing step number 12")).toEqual([
      {
        kind: "goToStep",
        stepIndex: 11
      }
    ]);
    expect(parseCues("Showing step zero.")).toEqual([]);
    expect(parseCues("Showing step.")).toEqual([]);
  });

  it("finds several cues in the order they were said", () => {
    expect(parseCues("Stopping the walkthrough. Starting a walkthrough: How is the database opened?")).toEqual([
      { kind: "stop" },
      {
        kind: "walkThrough",
        question: "How is the database opened?"
      }
    ]);
  });

  it("stays quiet for ordinary speech and for a cue without its question", () => {
    expect(parseCues("In the next step we show the router.")).toEqual([]);
    expect(parseCues("Let me know when you want to start a walkthrough.")).toEqual([]);
    expect(parseCues("Starting a walkthrough:")).toEqual([]);
  });

  it("counts a cue inside Hebrew speech", () => {
    expect(parseCues("בסדר. Showing the next step. כאן אנחנו")).toEqual([{ kind: "nextStep" }]);
  });
});

describe("the brief", () => {
  it("teaches every cue word for word, then asks for Ready", () => {
    for (const language of LIVE_LANGUAGES) {
      const brief = briefFor({
        language,
        base: BASE
      });
      for (const cue of VOICE_CUES) {
        expect(brief).toContain(`"${cue.phrase}"`);
      }
      expect(brief).toContain(language.rule);
      expect(brief.endsWith("Reply to this message with only the word Ready.")).toBe(true);
    }
  });

  it("gives an example cue the parser reads", () => {
    const example =
      /as in "([^"]+)"/.exec(
        briefFor({
          language: ENGLISH,
          base: BASE
        })
      )?.[1] ?? "";
    expect(parseCues(example)).toEqual([
      {
        kind: "goToStep",
        stepIndex: 2
      }
    ]);
  });

  it("has a spoken nudge for every event in every language", () => {
    for (const language of LIVE_LANGUAGES) {
      for (const event of CLIP_EVENTS) {
        expect(
          nudgeText({
            event,
            language
          }).trim()
        ).not.toBe("");
      }
    }
  });
});
