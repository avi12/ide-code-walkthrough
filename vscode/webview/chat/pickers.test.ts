import { modelId } from "@ide-code-walkthrough/shared";
import { agentId, effortId, type EffortView, type ModelOption } from "@ide-code-walkthrough/shared/protocol";
import { describe, expect, it } from "vitest";

import { currentEffortLevel, effortMenuLevels, modelButtonLabel, modelRows } from "./pickers.ts";

function option({ agent, agentName, model = "" }: { agent: string; agentName: string; model?: string }) {
  return {
    agent: agentId(agent),
    agentName,
    model: modelId(model) ?? ""
  } satisfies ModelOption;
}

describe("modelRows", () => {
  it("puts a heading before each agent's first entry and none before Auto", () => {
    const rows = modelRows([
      option({
        agent: "auto",
        agentName: "Auto"
      }),
      option({
        agent: "claude",
        agentName: "Claude"
      }),
      option({
        agent: "claude",
        agentName: "Claude",
        model: "opus"
      }),
      option({
        agent: "codex",
        agentName: "Codex"
      })
    ]);
    expect(rows.map(row => row.heading)).toEqual([undefined, "Claude", undefined, "Codex"]);
  });
});

describe("modelButtonLabel", () => {
  it("names the agent and its model, or just Auto", () => {
    expect(
      modelButtonLabel(
        option({
          agent: "auto",
          agentName: "Auto"
        })
      )
    ).toBe("Auto");
    expect(
      modelButtonLabel(
        option({
          agent: "claude",
          agentName: "Claude"
        })
      )
    ).toBe("Claude · default");
    expect(
      modelButtonLabel(
        option({
          agent: "claude",
          agentName: "Claude",
          model: "opus"
        })
      )
    ).toBe("Claude · opus");
  });
});

describe("effort", () => {
  const effort: EffortView = {
    current: effortId("high"),
    levels: [
      {
        id: effortId("low"),
        label: "Low"
      },
      {
        id: effortId("high"),
        label: "High"
      }
    ]
  };

  it("lists the highest first and the default last", () => {
    expect(effortMenuLevels(effort).map(level => level.id)).toEqual(["high", "low", ""]);
  });

  it("words the current level, or the default", () => {
    expect(currentEffortLevel(effort).label).toBe("High effort");
    expect(
      currentEffortLevel({
        ...effort,
        current: effortId("")
      }).label
    ).toBe("Default effort");
  });
});
