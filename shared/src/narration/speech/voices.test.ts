import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import { GOOGLE_VOICES } from "@/shared/src/testing/google-voices.ts";

import type { Voice, VoiceGender } from "./types.ts";
import { detectScriptLanguage, parseVoiceList, pickVoice, voiceFor } from "./voices.ts";

function voice({ shortName, locale, gender = "Female" }: { shortName: string; locale: string; gender?: VoiceGender }) {
  return {
    shortName: brand<VoiceName>(shortName),
    locale,
    gender
  } satisfies Voice;
}
function name(value: string) {
  return brand<VoiceName>(value);
}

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

  it("stays with the company of the voice picked", () => {
    const everyone = [...GOOGLE_VOICES, ...voices];
    function pickFromAll({ locale, preferredVoice }: { locale: string; preferredVoice: VoiceName }) {
      return pickVoice({
        voices: everyone,
        locale,
        preferredVoice
      });
    }
    expect(
      pickFromAll({
        locale: "he",
        preferredVoice: aria
      })
    ).toBe("he-IL-HilaNeural");
    // No voice of Microsoft's speaks Finnish here, and Google's that would is not asked
    expect(
      pickFromAll({
        locale: "fi",
        preferredVoice: aria
      })
    ).toBe("en-US-AriaNeural");
    // Glow reads English only, Orbit whatever the text is in
    expect(
      pickFromAll({
        locale: "he",
        preferredVoice: name("google-Glow")
      })
    ).toBe("google-Dipper");
    expect(
      pickFromAll({
        locale: "he",
        preferredVoice: name("google-Orbit")
      })
    ).toBe("google-Orbit");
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
    expect(parseVoiceList("<html>").ok).toBe(false);
  });

  it("describes a voice by the personalities Microsoft gives it", () => {
    const listed = {
      ShortName: "en-US-AriaNeural",
      Locale: "en-US",
      Gender: "Female"
    };
    const list = parseVoiceList(
      JSON.stringify([
        {
          ...listed,
          VoiceTag: {
            ContentCategories: ["News"],
            VoicePersonalities: ["Positive", "Confident"]
          }
        },
        {
          ...listed,
          VoiceTag: {
            VoicePersonalities: "Positive"
          }
        }
      ])
    );
    expect(list.ok && list.value.map(({ description }) => description)).toEqual(["Positive · Confident", undefined]);
  });

  it("keeps a listed voice whose gender it does not know", () => {
    expect(parseVoiceList('[{"ShortName":"en-US-AvaNeural","Locale":"en-US","Gender":"Neutral"}]')).toEqual({
      ok: true,
      value: [
        {
          shortName: "en-US-AvaNeural",
          locale: "en-US",
          gender: undefined
        }
      ]
    });
  });
});
