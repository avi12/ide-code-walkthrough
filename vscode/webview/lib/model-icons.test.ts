import { describe, expect, it } from "vitest";

import { effortBars, effortColor, modelIconFor } from "./model-icons.ts";

describe("modelIconFor", () => {
  it("matches the first rule, so an API agent keeps its badge", () => {
    expect(modelIconFor("anthropic-api").badge).toBe("key");
    expect(modelIconFor("ollama").badge).toBe("local");
  });

  it("finds families by name, case-insensitively", () => {
    expect(modelIconFor("Claude-Opus-4").color).toBe("#e0a526");
    expect(modelIconFor("gpt-5-codex").color).toBe("#0ea5a5");
    expect(modelIconFor("gemini-2.5-flash").glyph).toContain("M9 2L4 9");
  });

  it("falls back to the default glyph", () => {
    expect(modelIconFor("something-new").badge).toBeUndefined();
    expect(modelIconFor("something-new").color).toBe("#8a94a6");
  });
});

describe("effort", () => {
  it("rises with the level and defaults to none", () => {
    expect(effortBars("")).toBe(0);
    expect(effortBars("max")).toBe(5);
    expect(effortBars("unknown")).toBe(0);
    expect(effortColor("unknown")).toBe(effortColor(""));
  });
});
