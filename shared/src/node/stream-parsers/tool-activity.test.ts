import { describe, expect, it } from "vitest";

import { createToolActivity } from "./tool-activity.ts";

const activity = createToolActivity("C:\\work\\app\\");

describe("tool activity", () => {
  it("paths inside the project are shown relative, case-insensitively", () => {
    expect(activity.relative("c:\\Work\\app\\src\\Main.kt")).toBe("src/Main.kt");
    expect(activity.relative("C:\\work\\app")).toBe("the project");
    expect(activity.relative("D:\\other\\x.kt")).toBe("D:/other/x.kt");
    expect(activity.relative("src/x.kt")).toBe("src/x.kt");
  });

  it("progress lines", () => {
    expect(activity.reading("C:\\work\\app\\src\\a.kt")).toBe("Reading src/a.kt");
    expect(activity.reading(undefined)).toBe("Reading a file");
    expect(activity.searching("fooBar")).toBe("Searching for fooBar");
    expect(activity.listing(undefined)).toBe("Listing files");
    expect(activity.using("web_fetch")).toBe("Using web_fetch");
  });

  it("long or multi-line text is shortened", () => {
    expect(activity.running("echo a\necho b")).toBe("Running echo a…");
    expect(activity.searching("x".repeat(200))).toBe(`Searching for ${"x".repeat(80)}…`);
  });
});
