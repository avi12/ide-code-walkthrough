import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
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

function voice({ shortName, locale, gender = "Female" }: { shortName: string; locale: string; gender?: string }) {
  return {
    shortName: brand<VoiceName>(shortName),
    locale,
    gender
  } satisfies Voice;
}
function name(value: string) {
  return brand<VoiceName>(value);
}

describe("VoiceCatalog", () => {
  const catalog = createVoiceCatalog([
    voice({
      shortName: "en-US-AriaNeural",
      locale: "en-US"
    }),
    voice({
      shortName: "en-US-AndrewMultilingualNeural",
      locale: "en-US",
      gender: "Male"
    }),
    voice({
      shortName: "en-GB-SoniaNeural",
      locale: "en-GB"
    }),
    voice({
      shortName: "he-IL-HilaNeural",
      locale: "he-IL"
    })
  ]);

  it("reads voices as a name and a gender", () => {
    expect(
      voiceLabel(
        voice({
          shortName: "en-US-AriaNeural",
          locale: "en-US"
        })
      )
    ).toBe("Aria · Female");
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
    voice({
      shortName: "en-US-AriaNeural",
      locale: "en-US",
      gender: "Female"
    }),
    voice({
      shortName: "en-GB-RyanNeural",
      locale: "en-GB",
      gender: "Male"
    }),
    voice({
      shortName: "he-IL-AvriNeural",
      locale: "he-IL",
      gender: "Male"
    }),
    voice({
      shortName: "he-IL-HilaNeural",
      locale: "he-IL",
      gender: "Female"
    }),
    voice({
      shortName: "ar-EG-ShakirNeural",
      locale: "ar-EG",
      gender: "Male"
    }),
    voice({
      shortName: "ar-SA-ZariyahNeural",
      locale: "ar-SA",
      gender: "Female"
    }),
    voice({
      shortName: "fr-BE-CharlineNeural",
      locale: "fr-BE",
      gender: "Female"
    }),
    voice({
      shortName: "fr-FR-DeniseNeural",
      locale: "fr-FR",
      gender: "Female"
    })
  ];
  const aria = name("en-US-AriaNeural");
  function pick({ locale, preferredVoice = aria }: { locale: string; preferredVoice?: VoiceName }) {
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
    expect(pick({ locale: "en" })).toBe("en-US-AriaNeural");
  });

  it("switches to a voice of the same gender in the other language", () => {
    expect(pick({ locale: "he" })).toBe("he-IL-HilaNeural");
    expect(
      pick({
        locale: "he",
        preferredVoice: name("en-GB-RyanNeural")
      })
    ).toBe("he-IL-AvriNeural");
  });

  it("honours an exact locale over gender", () => {
    expect(pick({ locale: "ar-EG" })).toBe("ar-EG-ShakirNeural");
  });

  it("reads a bare language as its main region", () => {
    expect(pick({ locale: "fr" })).toBe("fr-FR-DeniseNeural");
    expect(pick({ locale: "not a locale" })).toBe("en-US-AriaNeural");
  });

  it("falls back to the preferred voice when no voice speaks the language", () => {
    expect(pick({ locale: "fi" })).toBe("en-US-AriaNeural");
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
      value: [
        voice({
          shortName: "en-US-AriaNeural",
          locale: "en-US",
          gender: "Female"
        })
      ]
    });
    expect(parseVoiceList("{}").ok).toBe(false);
  });
});
