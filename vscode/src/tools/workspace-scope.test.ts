import { describe, expect, it } from "vitest";

import { resolveInside } from "./workspace-scope.ts";

describe("resolveInside", () => {
  it("resolves a path under the root", () => {
    expect(resolveInside("C:\\repo", "src\\a.ts")).toEqual({
      kind: "inside",
      relativePath: "src/a.ts",
      absolutePath: "C:/repo/src/a.ts"
    });
  });

  it("treats blank and dot as the root", () => {
    expect(resolveInside("/repo", ".")).toMatchObject({
      kind: "inside",
      relativePath: ""
    });
  });

  it("refuses escapes and absolute paths", () => {
    expect(resolveInside("/repo", "../x").kind).toBe("outside");
    expect(resolveInside("/repo", "a/../../x").kind).toBe("outside");
    expect(resolveInside("/repo", "/etc/passwd").kind).toBe("outside");
    expect(resolveInside("/repo", "C:/Windows").kind).toBe("outside");
  });

  it("allows a dot-dot that stays inside", () => {
    expect(resolveInside("/repo", "a/../b")).toMatchObject({
      kind: "inside",
      relativePath: "b"
    });
  });
});
