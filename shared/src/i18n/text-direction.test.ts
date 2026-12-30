import { describe, expect, it } from "vitest";

import { directionOfText } from "@/shared/src/i18n/text-direction.ts";

describe("directionOfText", () => {
  it.each([
    ["Latin text", "Hello there", "ltr"],
    ["Hebrew text", "שלום עולם", "rtl"],
    ["Arabic text", "مرحبا بالعالم", "rtl"],
    ["text whose first strong character is Hebrew, after neutral ones", "  123 - שלום", "rtl"],
    ["text whose first strong character is Latin, after neutral ones", '"42" words', "ltr"],
    ["mixed text that starts in Latin", "Hello שלום", "ltr"],
    ["mixed text that starts in Hebrew", "שלום Hello", "rtl"],
    ["empty text", "", "ltr"],
    ["neutral-only text", "123 .,!", "ltr"]
  ])("reads %s in its direction", (_name, text, direction) => {
    expect(directionOfText(text)).toBe(direction);
  });
});
