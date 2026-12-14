import { describe, expect, it } from "vitest";

import { resolveInside } from "./workspace-scope.ts";

describe("resolveInside", () => {
  it("resolves a path under the root", () => {
    expect(
      resolveInside({
        root: "C:\\repo",
        relative: "src\\a.ts"
      })
    ).toEqual({
      kind: "inside",
      relativePath: "src/a.ts",
      absolutePath: "C:/repo/src/a.ts"
    });
  });

  it("treats blank and dot as the root", () => {
    expect(
      resolveInside({
        root: "/repo",
        relative: "."
      })
    ).toMatchObject({
      kind: "inside",
      relativePath: ""
    });
  });

  it("refuses escapes and absolute paths", () => {
    expect(
      resolveInside({
        root: "/repo",
        relative: "../x"
      }).kind
    ).toBe("outside");
    expect(
      resolveInside({
        root: "/repo",
        relative: "a/../../x"
      }).kind
    ).toBe("outside");
    expect(
      resolveInside({
        root: "/repo",
        relative: "/etc/passwd"
      }).kind
    ).toBe("outside");
    expect(
      resolveInside({
        root: "/repo",
        relative: "C:/Windows"
      }).kind
    ).toBe("outside");
  });

  it("allows a dot-dot that stays inside", () => {
    expect(
      resolveInside({
        root: "/repo",
        relative: "a/../b"
      })
    ).toMatchObject({
      kind: "inside",
      relativePath: "b"
    });
  });
});
