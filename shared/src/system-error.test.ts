import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { isNotFound, systemErrorCode } from "./system-error.ts";

describe("a failure of the operating system", () => {
  it("is known by the system's name for it", async () => {
    const error: unknown = await readFile("no such file").catch((failure: unknown) => failure);
    expect(systemErrorCode(error)).toBe("ENOENT");
    expect(isNotFound(error)).toBe(true);
  });

  it.each([new Error("ours"), { code: 1 }, "ENOENT", undefined])("is not taken for one when it is %s", failure => {
    expect(systemErrorCode(failure)).toBeUndefined();
    expect(isNotFound(failure)).toBe(false);
  });
});
