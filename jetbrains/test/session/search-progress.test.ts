import { describe, expect, it } from "vitest";

import { searchProgress, splitProgress } from "@/shared/src/search-progress.ts";

describe("splitProgress", () => {
  it("sets a search's pattern apart from its words", () => {
    expect(splitProgress(searchProgress("a|b"))).toEqual({
      words: "Searching for",
      pattern: "a|b"
    });
  });

  it("leaves any other line whole", () => {
    expect(splitProgress("Reading a.ts")).toEqual({
      words: "Reading a.ts",
      pattern: undefined
    });
  });
});
