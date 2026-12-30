import { describe, expect, it } from "vitest";

import { insideProject } from "./project-files.ts";

describe("insideProject", () => {
  it.each([
    ["src\\a.ts", "src/a.ts"],
    [".", ""],
    ["", ""],
    ["a/../b", "b"]
  ])("resolves %j under the root", (requested, path) => {
    expect(insideProject(requested)).toEqual({
      kind: "inside",
      path
    });
  });

  it.each(["../x", "a/../../x", "/etc/passwd", "C:/Windows"])("refuses %j", requested => {
    expect(insideProject(requested).kind).toBe("refused");
  });
});
