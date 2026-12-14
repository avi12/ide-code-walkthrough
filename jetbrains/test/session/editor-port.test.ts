import { describe, expect, it } from "vitest";

import { recordingEditor, stepAt } from "@/jetbrains/test/fakes.ts";

describe("the JetBrains editor port", () => {
  it("opens, lights and scrolls the absolute path, and keeps the code in view above the embed", async () => {
    const { presenter, log, keptFrom } = recordingEditor();
    await presenter.show(
      stepAt({
        start: 3,
        end: 6
      })
    );
    await presenter.focusSentence(0);
    await presenter.clear();
    expect(log).toEqual([
      "open /work/src/app.ts:2",
      "mark 2-5 additionalSyntax",
      "card after 5",
      "scroll 2",
      "mark 2-2 selection",
      "card moves after 2",
      "scroll 2",
      "unmark 2-5",
      "unmark 2-2",
      "card gone"
    ]);
    expect(keptFrom).toEqual([2, 2]);
  });
});
