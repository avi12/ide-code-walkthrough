import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { ModelId } from "@/shared/src/model.ts";

import { collapseEffortVariants, variantEfforts, withEffortVariant } from "./effort-variants.ts";

function model({ id, name }: { id: string; name: string }) {
  return {
    id: brand<ModelId>(id),
    name,
    isListed: true
  };
}

const listed = collapseEffortVariants([
  model({
    id: "neon-high",
    name: "Neon (High)"
  }),
  model({
    id: "neon-low",
    name: "Neon (Low)"
  }),
  model({
    id: "gpt-codex-max",
    name: "GPT Codex Max"
  })
]);

function sent({ id, effort }: { id: string | undefined; effort: "low" | undefined }) {
  return withEffortVariant({
    request: {
      projectRoot: "/",
      prompt: "",
      resumeSessionId: undefined,
      model: id === undefined ? undefined : brand<ModelId>(id),
      effort
    },
    listed,
    defaultModel: brand<ModelId>("neon")
  }).model;
}

describe("effort variants", () => {
  it("lists a model once, with its own levels", () => {
    expect(listed.map(entry => entry.name)).toEqual(["Neon", "GPT Codex Max"]);
    expect(variantEfforts(listed[0])).toEqual(["low", "high"]);
    expect(variantEfforts(listed[1])).toBeUndefined();
  });

  it("asks for the row of the picked level", () => {
    expect(
      sent({
        id: "neon",
        effort: "low"
      })
    ).toBe("neon-low");
    expect(
      sent({
        id: "neon",
        effort: undefined
      })
    ).toBe("neon-high");
    expect(
      sent({
        id: "neon-low",
        effort: undefined
      })
    ).toBe("neon-low");
    expect(
      sent({
        id: undefined,
        effort: "low"
      })
    ).toBe("neon-low");
    expect(
      sent({
        id: undefined,
        effort: undefined
      })
    ).toBeUndefined();
  });
});
