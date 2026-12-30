import type { StaleFromView } from "@ide-code-walkthrough/shared/protocol";
import { describe, expect, it } from "vitest";

import { rewrittenShare, rewrittenSteps } from "@/jetbrains/src/view/memory/rewritten-steps.ts";
import { brand } from "@/shared/src/brand.ts";

describe("rewrittenSteps", () => {
  const staleFrom: StaleFromView = {
    turn: brand<StaleFromView["turn"]>(2),
    step: 1,
    changed: []
  };

  it.each([
    ["reports the stale steps while the agent rewrites them", true, ["agent"], staleFrom],
    ["reports nothing while the steps are only stale", false, ["agent"], undefined],
    ["leaves the answer to a new question at the chat's end", true, ["agent", "user"], undefined]
  ] as const)("%s", (_, isBusy, roles, rewritten) => {
    expect(
      rewrittenSteps({
        isBusy,
        staleFrom,
        turns: roles.map(role => ({ role }))
      })
    ).toBe(rewritten);
  });
});

describe("rewrittenShare", () => {
  const turn = brand<StaleFromView["turn"]>(2);

  function rewrite(streamingText: string) {
    return {
      isBusy: true,
      staleFrom: {
        turn,
        step: 1,
        changed: []
      },
      streamingText,
      turns: [
        {
          id: turn,
          role: "agent" as const,
          walkthrough: {
            steps: [1, 2, 3, 4]
          }
        }
      ]
    };
  }

  it("knows no share before the first step is written", () => {
    expect(rewrittenShare(rewrite(""))).toBeUndefined();
  });

  it("counts written steps against those being rewritten, never reaching the end", () => {
    const fence = "```walkthrough\n";
    expect(rewrittenShare(rewrite(`${fence}"startLine" "startLine"`))).toBe(0.5);
    expect(rewrittenShare(rewrite(`${fence}${'"startLine" '.repeat(9)}`))).toBe(0.75);
  });
});
