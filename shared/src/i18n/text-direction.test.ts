import { describe, expect, it } from "vitest";

import { directionOfText } from "@/shared/src/i18n/text-direction.ts";

describe("directionOfText", () => {
  it("reads Latin text left to right", () => {
    expect(directionOfText("Hello there")).toBe("ltr");
  });

  it("reads Hebrew text right to left", () => {
    expect(directionOfText("שלום עולם")).toBe("rtl");
  });

  it("reads Arabic text right to left", () => {
    expect(directionOfText("مرحبا بالعالم")).toBe("rtl");
  });

  it("skips neutral characters to the first strong one", () => {
    expect(directionOfText("  123 - שלום")).toBe("rtl");
    expect(directionOfText('"42" words')).toBe("ltr");
  });

  it("goes by the first strong character when the two scripts are mixed", () => {
    expect(directionOfText("Hello שלום")).toBe("ltr");
    expect(directionOfText("שלום Hello")).toBe("rtl");
  });

  it("defaults to left to right for empty or neutral-only text", () => {
    expect(directionOfText("")).toBe("ltr");
    expect(directionOfText("123 .,!")).toBe("ltr");
  });
});
