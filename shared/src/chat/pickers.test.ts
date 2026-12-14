import { describe, expect, it } from "vitest";

import { modelId } from "@/shared/src/index.ts";
import { agentId, effortId, type EffortView, type ModelOption } from "@/shared/src/protocol/index.ts";

import { currentEffortLevel, effortMenuLevels, modelButtonLabel } from "./pickers.ts";

function option({
  agent,
  agentName,
  model = "",
  modelName = ""
}: {
  agent: string;
  agentName: string;
  model?: string;
  modelName?: string;
}) {
  return {
    agent: agentId(agent),
    agentName,
    model: modelId(model) ?? "",
    modelName
  } satisfies ModelOption;
}

describe("modelButtonLabel", () => {
  it("names the model, or the agent when no model is named", () => {
    expect(
      modelButtonLabel(
        option({
          agent: "claude",
          agentName: "Claude"
        })
      )
    ).toBe("Claude");
    expect(
      modelButtonLabel(
        option({
          agent: "claude",
          agentName: "Claude",
          model: "opus",
          modelName: "Claude Opus"
        })
      )
    ).toBe("Claude Opus");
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
