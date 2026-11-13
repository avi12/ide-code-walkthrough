import { VOICE_TOOLS } from "@ide-code-walkthrough/shared/voice";
import { liveLanguageById } from "@ide-code-walkthrough/shared/voice";
import { describe, expect, it } from "vitest";

import { EMPTY_SNAPSHOT } from "@/vscode/src/session/snapshot.ts";

import { answer, answered, asked, movedBy, question, stepAt, turnOf, walkthrough } from "./test-support.ts";
import { BriefingTracker, IDE_PREFIX, instructions, replySent, stepContext, stepMoved } from "./voice-brief.ts";

describe("VoiceBrief", () => {
  it("the instructions name the tools and the language", () => {
    const text = instructions("he");
    for (const tool of VOICE_TOOLS) {
      expect(text).toContain(tool.name);
    }
    expect(text).toContain(IDE_PREFIX);
    expect(text.endsWith(liveLanguageById("he").rule)).toBe(true);
  });

  it("the step context says where the step is and what it explains", () => {
    expect(
      stepContext(
        stepAt({
          snapshot: answered,
          cursor: {
            turn: turnOf(1),
            stepIndex: 1
          }
        })
      )
    ).toBe(
      'Walkthrough "Startup".\n' +
        'Step 2 of 2: "Router", in src/App.ts, line 30.\n' +
        "Explanation: Starts **here**\n" +
        "Spoken version: Then it routes."
    );
    expect(stepContext(asked)).toBeUndefined();
  });

  it("a walkthrough that arrives is spoken, once", () => {
    const tracker = new BriefingTracker(EMPTY_SNAPSHOT);
    expect(tracker.observe(asked)).toBeUndefined();
    const briefing = tracker.observe(answered);
    expect(briefing?.kind).toBe("spoken");
    expect(briefing?.text.startsWith(IDE_PREFIX)).toBe(true);
    expect(briefing?.text).toContain('"Startup", 2 steps');
    expect(briefing?.text).toContain("Step 1 of 2");
    expect(
      tracker.observe({
        ...answered,
        progress: "idle"
      })
    ).toBeUndefined();
  });

  it("an answer without a walkthrough is spoken too", () => {
    const tracker = new BriefingTracker(asked);
    const note = {
      id: turnOf(1),
      role: "agent" as const,
      text: "No agent CLI found",
      walkthrough: undefined
    };
    const briefing = tracker.observe({
      ...asked,
      turns: [question, note]
    });
    expect(briefing?.kind).toBe("spoken");
    expect(briefing?.text).toContain("No agent CLI found");
  });

  it("a step the user clicks to is quiet context, and a step a tool already reported is skipped", () => {
    const tracker = new BriefingTracker(answered);
    const clicked = movedBy({
      snapshot: answered,
      delta: 1
    });
    const briefing = tracker.observe(clicked);
    expect(briefing?.kind).toBe("quiet");
    expect(briefing?.text).toContain("Step 2 of 2");

    const back = movedBy({
      snapshot: clicked,
      delta: -1
    });
    tracker.markBriefed(back.cursor);
    expect(tracker.observe(back)).toBeUndefined();
  });

  it("a reset chat lets the same turn ids arrive again", () => {
    const tracker = new BriefingTracker(answered);
    expect(tracker.observe(EMPTY_SNAPSHOT)).toBeUndefined();
    expect(tracker.observe(answered)?.kind).toBe("spoken");
    expect(answer.walkthrough).toBe(walkthrough);
  });

  it("a step move answers with the new step, or says why it did not move", () => {
    const moved = stepMoved({
      before: answered,
      after: movedBy({
        snapshot: answered,
        delta: 1
      })
    });
    expect(moved.startsWith("Now on screen")).toBe(true);
    expect(moved).toContain("Router");
    const stuck = stepMoved({
      before: answered,
      after: movedBy({
        snapshot: answered,
        delta: -1
      })
    });
    expect(stuck.startsWith("There is no such step")).toBe(true);
    expect(
      stepMoved({
        before: asked,
        after: asked
      })
    ).toContain("No walkthrough");
  });

  it("a reply says where it went", () => {
    expect(
      replySent({
        isToPade: true,
        isPadeRequested: true
      })
    ).toContain("PADE session");
    expect(
      replySent({
        isToPade: false,
        isPadeRequested: true
      })
    ).toContain("No PADE session");
    expect(
      replySent({
        isToPade: false,
        isPadeRequested: false
      })
    ).toContain("coding agent");
  });
});
