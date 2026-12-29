import { describe, expect, it } from "vitest";

import { isMostlyNonLatin, languageOfScript, likelyLocale } from "./language.ts";

const LOCALES = ["en-US", "he-IL", "ja-JP", "zh-HK", "zh-CN", "uk-UA", "ru-RU", "ta-IN", "iu-Cans-CA", "mul"];

function languageIn(text: string) {
  return languageOfScript({
    text,
    locales: LOCALES
  });
}

describe("the language of a text", () => {
  it("is that of its script, for every script the voices have", () => {
    expect(languageIn("שלום, מה שלומך?")).toBe("he");
    expect(languageIn("こんにちは世界")).toBe("ja");
    expect(languageIn("你好世界")).toBe("zh");
    expect(languageIn("Привет, мир")).toBe("ru");
    expect(languageIn("வணக்கம் உலகம்")).toBe("ta");
    expect(languageIn("ᐊᐃᓐᖓᐃ")).toBe("iu");
  });

  it("is another one of that script where no voice speaks the likeliest", () => {
    expect(
      languageOfScript({
        text: "Привіт, світ",
        locales: ["en-US", "uk-UA"]
      })
    ).toBe("uk");
  });

  it("is unknown where no voice has the script", () => {
    expect(
      languageOfScript({
        text: "שלום",
        locales: ["en-US", "mul", "not a locale"]
      })
    ).toBeUndefined();
  });

  it("is looked for only when most letters are not Latin", () => {
    expect(isMostlyNonLatin("הקוד רץ ב-Node עם WebSocket ומחזיר")).toBe(true);
    expect(["The word שלום means peace", "Bonjour tout le monde", "12 + 3", ""].some(isMostlyNonLatin)).toBe(false);
  });
});

describe("likelyLocale", () => {
  it("adds the main region to a bare language only", () => {
    expect(["fr", "he", "pt", "ar-EG", "not a locale"].map(likelyLocale)).toEqual([
      "fr-FR",
      "he-IL",
      "pt-BR",
      "ar-EG",
      "not a locale"
    ]);
  });
});
