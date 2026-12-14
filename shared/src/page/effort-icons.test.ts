import { describe, expect, it } from "vitest";

import { effortBars, effortColor } from "./effort-icons.ts";

describe("effort", () => {
  it("rises with the level and defaults to none", () => {
    expect(effortBars("")).toBe(0);
    expect(effortBars("max")).toBe(5);
    expect(effortBars("unknown")).toBe(0);
    expect(effortColor("unknown")).toBe(effortColor(""));
  });
});
