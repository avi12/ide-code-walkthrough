import { describe, expect, it } from "vitest";

import type { ChatTurn, LineNumber, ProjectPath, TurnId, Walkthrough, WalkthroughStep } from "@/shared/src/model.ts";

import { captionLineId } from "./ids.ts";
import type { CaptionReport } from "./protocol.ts";
import { applyCaptionReport } from "./scraped-captions.ts";
import type { LineCaption } from "./scraped-captions.ts";
import { BASE_TITLE, buildView, EMPTY_VIEW_SNAPSHOT } from "./view.ts";
import type { CodeLine, ViewSnapshot } from "./view.ts";
import { MAX_CAPTIONS } from "./vocabulary.ts";

const first: WalkthroughStep = {
  file: "src/App.kt" as ProjectPath,
  lines: {
    start: 10 as LineNumber,
    end: 11 as LineNumber
  },
  title: "Entry point",
  explanation: "Starts here",
  mermaid: undefined,
  narration: "It starts here.",
  area: undefined,
  focus: []
};
const second: WalkthroughStep = {
  ...first,
  title: "Router",
  lines: {
    start: 30 as LineNumber,
    end: 30 as LineNumber
  },
  explanation: "Routes the call"
};
const walkthrough: Walkthrough = {
  title: "Startup",
  summary: "How it boots",
  steps: [first, second]
};
function turn(id: number, role: ChatTurn["role"], text: string, withWalkthrough?: Walkthrough) {
  return {
    id: id as TurnId,
    role,
    text,
    walkthrough: withWalkthrough
  } satisfies ChatTurn;
}
const answered: ViewSnapshot = {
  turns: [turn(0, "user", "How does startup work?"), turn(1, "agent", "Here is the walk", walkthrough)],
  cursor: {
    turn: 1 as TurnId,
    stepIndex: 0
  },
  isBusy: false
};
const code: readonly CodeLine[] = [
  {
    number: 10,
    text: "fun main() {"
  },
  {
    number: 11,
    text: "  start()"
  }
];
function texts(snapshot: ViewSnapshot, lines?: readonly CodeLine[]) {
  return buildView(snapshot, lines).blocks.map(block => block.text);
}

describe("buildView", () => {
  it("says when nothing is on screen yet", () => {
    const view = buildView(EMPTY_VIEW_SNAPSHOT, undefined);
    expect(view.title).toBe(BASE_TITLE);
    expect(texts(EMPTY_VIEW_SNAPSHOT)).toContain("No walkthrough is on screen yet.");
  });

  it("shows the step on screen with numbered code, explanation and narration, then every step", () => {
    const view = buildView(answered, code);
    expect(view.title).toBe("Code Walkthrough: Startup");
    const text = texts(answered, code);
    expect(text).toContain("On screen: step 1 of 2, Entry point");
    expect(text).toContain("In src/App.kt, lines 10 to 11.");
    expect(text).toContain("Code, each line after its number:\n10  fun main() {\n11    start()");
    expect(text).toContain("Explanation: Starts here");
    expect(text).toContain("Spoken version: It starts here.");
    expect(text).toContain("Step 2: Router, in src/App.kt, line 30. Routes the call");
    expect(view.blocks.find(block => block.text.startsWith("On screen"))?.kind).toBe("heading");
  });

  it("changes the id with what is shown and only then", () => {
    const onFirst = buildView(answered, code);
    expect(buildView({ ...answered }, code).id).toBe(onFirst.id);
    expect(
      buildView(
        {
          ...answered,
          cursor: {
            turn: 1 as TurnId,
            stepIndex: 1
          }
        },
        undefined
      ).id
    ).not.toBe(onFirst.id);
    expect(
      buildView(answered, [
        ...code,
        {
          number: 12,
          text: "}"
        }
      ]).id
    ).not.toBe(onFirst.id);
    expect(
      buildView(
        {
          ...answered,
          isBusy: true
        },
        code
      ).id
    ).not.toBe(onFirst.id);
  });

  it("carries an answer that came without a walkthrough", () => {
    const withReply: ViewSnapshot = {
      ...answered,
      turns: [...answered.turns, turn(2, "user", "Why?"), turn(3, "agent", "Because the cache is per user.")]
    };
    expect(texts(withReply, code)).toContain("The coding agent's latest answer");
    expect(texts(withReply, code)).toContain("Because the cache is per user.");
    expect(texts(answered, code)).not.toContain("The coding agent's latest answer");
  });
});

describe("applyCaptionReport", () => {
  function report(line: string, text: string, isFinal = false) {
    return {
      kind: "caption",
      line: captionLineId(line) as CaptionReport["line"],
      speaker: "gemini",
      text,
      isFinal
    } satisfies CaptionReport;
  }

  it("lets a growing line replace itself and close when final", () => {
    const growing = applyCaptionReport([], report("p-0", "Showing"));
    const done = applyCaptionReport(growing, report("p-0", "Showing the next step.", true));
    expect(done.map(line => line.caption)).toEqual([
      {
        speaker: "GEMINI",
        text: "Showing the next step.",
        isOpen: false
      }
    ]);
  });

  it("adds new lines and keeps only the latest", () => {
    const many = Array.from({ length: 20 }, (_, index) => index).reduce<readonly LineCaption[]>(
      (lines, index) => applyCaptionReport(lines, report(`p-${index}`, `line ${index}`)),
      []
    );
    expect(many).toHaveLength(MAX_CAPTIONS);
    expect(many.at(-1)?.caption.text).toBe("line 19");
  });
});
