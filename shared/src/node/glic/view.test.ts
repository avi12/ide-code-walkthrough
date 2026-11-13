import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { ChatTurn, LineNumber, ProjectPath, TurnId, Walkthrough, WalkthroughStep } from "@/shared/src/model.ts";

import { captionLineId } from "./ids.ts";
import type { CaptionReport } from "./protocol.ts";
import { applyCaptionReport } from "./scraped-captions.ts";
import type { LineCaption } from "./scraped-captions.ts";
import { BASE_TITLE, buildView, EMPTY_VIEW_SNAPSHOT } from "./view.ts";
import type { CodeLine, ViewSnapshot } from "./view.ts";
import { MAX_CAPTIONS } from "./vocabulary.ts";

const first: WalkthroughStep = {
  file: brand<ProjectPath>("src/App.kt"),
  lines: {
    start: brand<LineNumber>(10),
    end: brand<LineNumber>(11)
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
    start: brand<LineNumber>(30),
    end: brand<LineNumber>(30)
  },
  explanation: "Routes the call"
};
const walkthrough: Walkthrough = {
  title: "Startup",
  summary: "How it boots",
  steps: [first, second]
};
function turn({
  id,
  role,
  text,
  withWalkthrough
}: {
  id: number;
  role: ChatTurn["role"];
  text: string;
  withWalkthrough?: Walkthrough;
}) {
  return {
    id: brand<TurnId>(id),
    role,
    text,
    walkthrough: withWalkthrough
  } satisfies ChatTurn;
}
const answered: ViewSnapshot = {
  turns: [
    turn({
      id: 0,
      role: "user",
      text: "How does startup work?"
    }),
    turn({
      id: 1,
      role: "agent",
      text: "Here is the walk",
      withWalkthrough: walkthrough
    })
  ],
  cursor: {
    turn: brand<TurnId>(1),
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
function texts({ snapshot, lines }: { snapshot: ViewSnapshot; lines?: readonly CodeLine[] }) {
  return buildView({
    snapshot,
    code: lines
  }).blocks.map(block => block.text);
}

describe("buildView", () => {
  it("says when nothing is on screen yet", () => {
    const view = buildView({
      snapshot: EMPTY_VIEW_SNAPSHOT,
      code: undefined
    });
    expect(view.title).toBe(BASE_TITLE);
    expect(texts({ snapshot: EMPTY_VIEW_SNAPSHOT })).toContain("No walkthrough is on screen yet.");
  });

  it("shows the step on screen with numbered code, explanation and narration, then every step", () => {
    const view = buildView({
      snapshot: answered,
      code
    });
    expect(view.title).toBe("Code Walkthrough: Startup");
    const text = texts({
      snapshot: answered,
      lines: code
    });
    expect(text).toContain("On screen: step 1 of 2, Entry point");
    expect(text).toContain("In src/App.kt, lines 10 to 11.");
    expect(text).toContain("Code, each line after its number:\n10  fun main() {\n11    start()");
    expect(text).toContain("Explanation: Starts here");
    expect(text).toContain("Spoken version: It starts here.");
    expect(text).toContain("Step 2: Router, in src/App.kt, line 30. Routes the call");
    expect(view.blocks.find(block => block.text.startsWith("On screen"))?.kind).toBe("heading");
  });

  it("changes the id with what is shown and only then", () => {
    const onFirst = buildView({
      snapshot: answered,
      code
    });
    expect(
      buildView({
        snapshot: {
          ...answered
        },
        code
      }).id
    ).toBe(onFirst.id);
    expect(
      buildView({
        snapshot: {
          ...answered,
          cursor: {
            turn: brand<TurnId>(1),
            stepIndex: 1
          }
        },
        code: undefined
      }).id
    ).not.toBe(onFirst.id);
    expect(
      buildView({
        snapshot: answered,
        code: [
          ...code,
          {
            number: 12,
            text: "}"
          }
        ]
      }).id
    ).not.toBe(onFirst.id);
    expect(
      buildView({
        snapshot: {
          ...answered,
          isBusy: true
        },
        code
      }).id
    ).not.toBe(onFirst.id);
  });

  it("carries an answer that came without a walkthrough", () => {
    const withReply: ViewSnapshot = {
      ...answered,
      turns: [
        ...answered.turns,
        turn({
          id: 2,
          role: "user",
          text: "Why?"
        }),
        turn({
          id: 3,
          role: "agent",
          text: "Because the cache is per user."
        })
      ]
    };
    expect(
      texts({
        snapshot: withReply,
        lines: code
      })
    ).toContain("The coding agent's latest answer");
    expect(
      texts({
        snapshot: withReply,
        lines: code
      })
    ).toContain("Because the cache is per user.");
    expect(
      texts({
        snapshot: answered,
        lines: code
      })
    ).not.toContain("The coding agent's latest answer");
  });
});

describe("applyCaptionReport", () => {
  function report({ line, text, isFinal = false }: { line: string; text: string; isFinal?: boolean }) {
    return {
      kind: "caption",
      line: captionLineId(line) as CaptionReport["line"],
      speaker: "gemini",
      text,
      isFinal
    } satisfies CaptionReport;
  }

  it("lets a growing line replace itself and close when final", () => {
    const growing = applyCaptionReport({
      lines: [],
      report: report({
        line: "p-0",
        text: "Showing"
      })
    });
    const done = applyCaptionReport({
      lines: growing,
      report: report({
        line: "p-0",
        text: "Showing the next step.",
        isFinal: true
      })
    });
    expect(done.map(line => line.caption)).toEqual([
      {
        speaker: "GEMINI",
        text: "Showing the next step.",
        isOpen: false
      }
    ]);
  });

  it("adds new lines and keeps only the latest", () => {
    let many: readonly LineCaption[] = [];
    for (let index = 0; index < 20; index += 1) {
      many = applyCaptionReport({
        lines: many,
        report: report({
          line: `p-${index}`,
          text: `line ${index}`
        })
      });
    }
    expect(many).toHaveLength(MAX_CAPTIONS);
    expect(many.at(-1)?.caption.text).toBe("line 19");
  });
});
