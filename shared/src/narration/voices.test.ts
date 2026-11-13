import { describe, expect, it } from "vitest";

import type { VoiceName } from "@/shared/src/model.ts";

import type { Voice } from "./types.ts";
import {
  createVoiceCatalog,
  detectScriptLanguage,
  parseVoiceList,
  personName,
  pickVoice,
  voiceFor,
  voiceLabel
} from "./voices.ts";

function voice(shortName: string, locale: string, gender = "Female") {
  return {
    shortName: shortName as VoiceName,
    locale,
    gender
  } satisfies Voice;
}
function name(value: string) {
  return value as VoiceName;
}

describe("VoiceCatalog", () => {
  const catalog = createVoiceCatalog([
    voice("en-US-AriaNeural", "en-US"),
    voice("en-US-AndrewMultilingualNeural", "en-US", "Male"),
    voice("en-GB-SoniaNeural", "en-GB"),
    voice("he-IL-HilaNeural", "he-IL")
  ]);

  it("reads voices as a name and a gender", () => {
    expect(voiceLabel(voice("en-US-AriaNeural", "en-US"))).toBe("Aria · Female");
    expect(personName(name("en-US-AndrewMultilingualNeural"))).toBe("Andrew Multilingual");
    expect(personName(name("zh-CN-liaoning-XiaobeiNeural"))).toBe("Xiaobei");
  });

  it("names and sorts languages, each listing only its own voices", () => {
    expect(catalog.languages.map(language => language.label)).toEqual([
      "English (United Kingdom)",
      "English (United States)",
      "Hebrew (Israel)"
    ]);
    expect(catalog.voicesIn("en-US").map(item => item.label)).toEqual(["Andrew Multilingual · Male", "Aria · Female"]);
    expect(catalog.localeOf(name("en-GB-SoniaNeural"))).toBe("en-GB");
    expect(catalog.localeOf(name("xx-XX-NobodyNeural"))).toBeUndefined();
  });
});

describe("voice language", () => {
  const voices = [
    voice("en-US-AriaNeural", "en-US", "Female"),
    voice("en-GB-RyanNeural", "en-GB", "Male"),
    voice("he-IL-AvriNeural", "he-IL", "Male"),
    voice("he-IL-HilaNeural", "he-IL", "Female"),
    voice("ar-EG-ShakirNeural", "ar-EG", "Male"),
    voice("ar-SA-ZariyahNeural", "ar-SA", "Female"),
    voice("fr-BE-CharlineNeural", "fr-BE", "Female"),
    voice("fr-FR-DeniseNeural", "fr-FR", "Female")
  ];
  const aria = name("en-US-AriaNeural");
  function pick(locale: string, preferredVoice = aria) {
    return pickVoice({
      voices,
      locale,
      preferredVoice
    });
  }

  it("names the language of a non-Latin script", () => {
    expect(detectScriptLanguage("שלום, מה שלומך?")?.code).toBe("he");
    expect(detectScriptLanguage("こんにちは世界")?.code).toBe("ja");
  });

  it("goes with the script most letters are in", () => {
    expect(detectScriptLanguage("הקוד רץ ב-Node עם WebSocket ומחזיר")?.code).toBe("he");
    expect(detectScriptLanguage("The word שלום means peace")).toBeUndefined();
  });

  it("leaves Latin text and empty text undecided", () => {
    expect(detectScriptLanguage("Bonjour tout le monde")).toBeUndefined();
    expect(detectScriptLanguage("")).toBeUndefined();
  });

  it("keeps the preferred voice when it speaks the language", () => {
    expect(pick("en")).toBe("en-US-AriaNeural");
  });

  it("switches to a voice of the same gender in the other language", () => {
    expect(pick("he")).toBe("he-IL-HilaNeural");
    expect(pick("he", name("en-GB-RyanNeural"))).toBe("he-IL-AvriNeural");
  });

  it("honours an exact locale over gender", () => {
    expect(pick("ar-EG")).toBe("ar-EG-ShakirNeural");
  });

  it("reads a bare language as its main region", () => {
    expect(pick("fr")).toBe("fr-FR-DeniseNeural");
    expect(pick("not a locale")).toBe("en-US-AriaNeural");
  });

  it("falls back to the preferred voice when no voice speaks the language", () => {
    expect(pick("fi")).toBe("en-US-AriaNeural");
  });

  it("picks a voice for text in another script", async () => {
    const hebrew = "שלום עולם";
    expect(
      await voiceFor({
        text: hebrew,
        requested: aria,
        voices: () => Promise.resolve(voices)
      })
    ).toBe("he-IL-HilaNeural");
    expect(
      await voiceFor({
        text: hebrew,
        requested: aria,
        voices: () => Promise.resolve(undefined)
      })
    ).toBe("en-US-AriaNeural");
  });

  it("never asks for the voice list for Latin text", async () => {
    const result = await voiceFor({
      text: "Hello",
      requested: aria,
      voices: () => Promise.reject(new Error("voice list fetched"))
    });
    expect(result).toBe("en-US-AriaNeural");
  });

  it("parses the voice list", () => {
    const body = '[{"ShortName":"en-US-AriaNeural","Locale":"en-US","Gender":"Female","FriendlyName":"Aria"},{"x":1}]';
    expect(parseVoiceList(body)).toEqual({
      ok: true,
      value: [voice("en-US-AriaNeural", "en-US", "Female")]
    });
    expect(parseVoiceList("{}").ok).toBe(false);
  });
});
