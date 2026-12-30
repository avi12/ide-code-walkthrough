import { brand } from "@ide-code-walkthrough/shared";
import type { LineNumber, ProjectPath, WalkthroughStep } from "@ide-code-walkthrough/shared";
import { describe, expect, it } from "vitest";

import { createEditorPresenter } from "@/visualstudio/host/src/ports/editor-presenter.ts";
import type { EditorPorts } from "@/visualstudio/host/src/ports/editor-presenter.ts";
import type { EditorShow } from "@/visualstudio/host/src/rpc/protocol.ts";

const FILE_LINE_COUNT = 10;
const STEP_SPAN = {
  startLine: 2,
  endLine: 5
};

function range({ start, end }: { start: number; end: number }) {
  return {
    start: brand<LineNumber>(start),
    end: brand<LineNumber>(end)
  };
}

const STEP: WalkthroughStep = {
  file: brand<ProjectPath>("src/app.ts"),
  lines: range({
    start: 3,
    end: 6
  }),
  title: "Entry",
  explanation: "",
  mermaid: undefined,
  narration: "First. Second.",
  area: undefined,
  focus: [
    range({
      start: 4,
      end: 4
    })
  ]
};

function presenterWith(lineCount: number | undefined) {
  const shown: EditorShow[] = [];
  const events: string[] = [];
  const ports = {
    show(request) {
      shown.push(request);
      events.push("show");
    },
    clear() {
      events.push("clear");
    },
    warn(message) {
      events.push(`warn ${message}`);
    },
    lineCountOf: () => Promise.resolve(lineCount),
    pathOf: step => `C:/repo/${step.file}`
  } satisfies EditorPorts;
  return {
    presenter: createEditorPresenter(ports),
    shown,
    events
  };
}

describe("EditorPresenter", () => {
  it("lights the step's 0-based lines, centred, with no focus", async () => {
    const { presenter, shown } = presenterWith(FILE_LINE_COUNT);
    await presenter.show(STEP);
    expect(shown).toEqual([
      {
        file: "C:/repo/src/app.ts",
        step: STEP_SPAN,
        focus: null
      }
    ]);
  });

  it("adds the sentence's lines only when they narrow the step", async () => {
    const { presenter, shown } = presenterWith(FILE_LINE_COUNT);
    await presenter.show(STEP);
    presenter.focusSentence(0);
    presenter.focusSentence(1);
    presenter.focusSentence(-1);
    expect(shown.slice(1).map(request => request.focus)).toEqual([
      {
        startLine: 3,
        endLine: 3
      },
      null,
      null
    ]);
    expect(shown.map(request => request.step)).toEqual([STEP_SPAN, STEP_SPAN, STEP_SPAN, STEP_SPAN]);
  });

  it("clamps the step to a shorter file", async () => {
    const { presenter, shown } = presenterWith(4);
    await presenter.show(STEP);
    expect(shown[0]?.step).toEqual({
      startLine: 2,
      endLine: 3
    });
  });

  it("keeps the step while switched off and lights it again when switched on", async () => {
    const { presenter, events } = presenterWith(FILE_LINE_COUNT);
    await presenter.setEnabled(false);
    await presenter.show(STEP);
    presenter.focusSentence(0);
    expect(events).toEqual(["clear"]);
    await presenter.setEnabled(true);
    expect(events).toEqual(["clear", "show"]);
  });

  it("lights nothing when it is switched off while the step's file is read", async () => {
    const { presenter, events } = presenterWith(FILE_LINE_COUNT);
    const shown = presenter.show(STEP);
    await presenter.setEnabled(false);
    await shown;
    expect(events).toEqual(["clear"]);
  });

  it("reports a step file that is gone", async () => {
    const { presenter, events } = presenterWith(undefined);
    await presenter.show(STEP);
    expect(events).toEqual(["clear", "warn Walkthrough step file not found: src/app.ts"]);
  });
});
