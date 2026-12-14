import { describe, expect, it } from "vitest";

import type { EditorCard, EditorFile, EditorPort } from "@/shared/src/editor/editor-port.ts";
import type { LineSpan } from "@/shared/src/editor/highlight/line-math.ts";

import { stepAt } from "./step-fixture.ts";
import { createStepPresenter } from "./step-presenter.ts";

const GONE_FILE: string = "gone.ts";

function spanText({ startLine, endLine }: LineSpan) {
  return `${startLine}-${endLine}`;
}

/** A presenter over an editor that records what is asked of it. */
function recordingPresenter({
  isShowingStepsWhileOff = false
}: {
  isShowingStepsWhileOff?: boolean;
} = {}) {
  const log: string[] = [];
  const card: EditorCard<EditorFile> = {
    moveTo({ lines }) {
      log.push(`card moves to ${spanText(lines)}`);
      return Promise.resolve();
    },
    dispose() {
      log.push("card dropped");
      return Promise.resolve();
    }
  };
  const port: EditorPort<EditorFile> = {
    isShowingStepsWhileOff,
    openFile: file => Promise.resolve(file === GONE_FILE ? null : { lineCount: 20 }),
    showFile({ lines, isLit }) {
      log.push(`show ${spanText(lines)}${isLit ? "" : " unlit"}`);
      return Promise.resolve();
    },
    highlight({ lines, mark }) {
      log.push(`mark ${mark} ${spanText(lines)}`);
      return Promise.resolve({
        remove() {
          log.push(`unmark ${mark} ${spanText(lines)}`);
          return Promise.resolve();
        }
      });
    },
    mountCard({ lines }) {
      log.push(`card at ${spanText(lines)}`);
      return Promise.resolve(card);
    },
    closeCard(mounted) {
      if (mounted !== undefined) {
        log.push("card closed");
      }

      return Promise.resolve();
    },
    scrollToTop({ line }) {
      log.push(`scroll ${line}`);
      return Promise.resolve();
    },
    warn(message) {
      log.push(`warn ${message}`);
    },
    dispose() {
      log.push("disposed");
    }
  };
  return {
    log,
    presenter: createStepPresenter(port)
  };
}

const FIRST_STEP = stepAt({
  start: 1,
  end: 2
});
const LATER_STEP = stepAt({
  start: 5,
  end: 6
});

describe("StepPresenter", () => {
  it("reports a step whose file is gone instead of throwing", async () => {
    const { presenter, log } = recordingPresenter();
    await presenter.show(
      stepAt({
        start: 1,
        end: 2,
        file: GONE_FILE
      })
    );
    expect(log).toEqual(["warn Walkthrough step file not found: gone.ts"]);
  });

  it("moves the card and swaps the marks when the step changes, and clears both when it ends", async () => {
    const { presenter, log } = recordingPresenter();
    await presenter.show(FIRST_STEP);
    await presenter.show(LATER_STEP);
    await presenter.clear();
    expect(log).toEqual([
      "show 0-1",
      "mark step 0-1",
      "card at 0-1",
      "scroll 0",
      "unmark step 0-1",
      "show 4-5",
      "mark step 4-5",
      "card moves to 4-5",
      "scroll 4",
      "unmark step 4-5",
      "card closed"
    ]);
  });

  it("shows only the latest of two steps asked for at once", async () => {
    const { presenter, log } = recordingPresenter();
    await Promise.all([presenter.show(FIRST_STEP), presenter.show(LATER_STEP)]);
    expect(log).toEqual(["show 4-5", "mark step 4-5", "card at 4-5", "scroll 4"]);
  });

  it("remembers the step while turned off, and shows it again when turned on", async () => {
    const { presenter, log } = recordingPresenter();
    await presenter.setEnabled(false);
    await presenter.show(FIRST_STEP);
    expect(log).toEqual([]);
    await presenter.setEnabled(true);
    expect(log).toContain("card at 0-1");
  });

  it("still brings the file on screen while off, for an editor that asks for it", async () => {
    const { presenter, log } = recordingPresenter({ isShowingStepsWhileOff: true });
    await presenter.setEnabled(false);
    await presenter.show(FIRST_STEP);
    expect(log).toEqual(["show 0-1 unlit"]);
  });

  it("moves the card under the spoken sentence's lines, and back under the step for a sentence with none", async () => {
    const { presenter, log } = recordingPresenter();
    await presenter.show(
      stepAt({
        start: 3,
        end: 6
      })
    );
    log.length = 0;
    await presenter.focusSentence(0);
    expect(log).toEqual(["mark focus 2-2", "card moves to 2-2", "scroll 2"]);
    log.length = 0;
    await presenter.focusSentence(1);
    expect(log).toEqual(["unmark focus 2-2", "card moves to 2-5"]);
  });
});
