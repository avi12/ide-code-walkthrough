import { describe, expect, it } from "vitest";

import { parseModelState } from "./records.ts";

describe("parseModelState", () => {
  it("reads the model and effort the session answers with", () => {
    expect(parseModelState('{"transcript":"t","model":"claude-sonnet-5-5","effort":"low"}')?.active).toEqual({
      model: "claude-sonnet-5-5",
      effort: "low"
    });
  });

  it("says nothing when PADE wrote neither", () => {
    expect(parseModelState('{"transcript":"t"}')?.active).toBeUndefined();
  });
});
