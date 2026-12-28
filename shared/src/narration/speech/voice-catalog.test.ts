import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";

import { GOOGLE_VOICES } from "./google-voices.ts";
import { DEFAULT_VOICE } from "./types.ts";
import type { Voice, VoiceGender } from "./types.ts";
import { createVoiceCatalog, personName, voiceLabel } from "./voice-catalog.ts";
import type { VoiceGroupId } from "./voice-catalog.ts";
import { voiceProvider } from "./voice-provider.ts";

function name(value: string) {
  return brand<VoiceName>(value);
}
function voice({ shortName, locale, gender = "Female" }: { shortName: string; locale: string; gender?: VoiceGender }) {
  return {
    shortName: name(shortName),
    locale,
    gender
  } satisfies Voice;
}

const catalog = createVoiceCatalog({
  voices: [
    ...GOOGLE_VOICES,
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
  ],
  unavailable: []
});
function labelsIn(group: string) {
  return catalog.voicesIn(brand<VoiceGroupId>(group)).map(item => item.label);
}

describe("voiceLabel", () => {
  it("says who speaks, whose voice it is and its gender", () => {
    expect(
      voiceLabel(
        voice({
          shortName: "en-US-AriaNeural",
          locale: "en-US"
        })
      )
    ).toBe("Aria · Microsoft · Female");
    expect(personName(name("en-US-AndrewMultilingualNeural"))).toBe("Andrew Multilingual");
    expect(personName(name("zh-CN-liaoning-XiaobeiNeural"))).toBe("Xiaobei");
  });

  it("leaves out a gender the service does not name", () => {
    expect(
      voiceLabel({
        shortName: name("en-US-AriaNeural"),
        locale: "en-US",
        gender: undefined
      })
    ).toBe("Aria · Microsoft");
  });
});

describe("VoiceCatalog", () => {
  it("names and sorts languages, one row for each company", () => {
    expect(catalog.languages.map(language => language.label)).toEqual([
      "Any language",
      "English (United Kingdom)",
      "English (United Kingdom)",
      "English (United States)",
      "English (United States)",
      "Hebrew (Israel)"
    ]);
  });

  it("offers each company's own languages, and none to pick first where the voices read any", () => {
    expect(
      catalog.companies.map(({ label, isAnyLanguage, languages }) => ({
        label,
        isAnyLanguage,
        groups: languages.map(language => language.id)
      }))
    ).toEqual([
      {
        label: "Microsoft",
        isAnyLanguage: false,
        groups: ["microsoft/en-GB", "microsoft/en-US", "microsoft/he-IL"]
      },
      {
        label: "Google",
        isAnyLanguage: true,
        groups: ["google/mul", "google/en-GB", "google/en-US"]
      },
      {
        label: "Claude",
        isAnyLanguage: false,
        groups: []
      }
    ]);
  });

  it("starts a company with the default voice when it is its own, otherwise with its first", () => {
    expect(catalog.firstVoiceOf("microsoft")).toBe(DEFAULT_VOICE);
    expect(catalog.firstVoiceOf("google")).toBe("google-Capella");
  });

  it("keeps a company whose voices could not be listed, with nothing to pick", () => {
    const offline = createVoiceCatalog({
      voices: GOOGLE_VOICES,
      unavailable: ["microsoft"]
    });
    expect(offline.companies.map(({ provider, languages }) => [provider, languages.length])).toEqual([
      ["microsoft", 0],
      ["google", 3],
      ["claude", 0]
    ]);
    expect(offline.firstVoiceOf("microsoft")).toBeUndefined();
  });

  it("lists only one company's voices under a row, so picking a language never changes the company", () => {
    expect(labelsIn("microsoft/en-US")).toEqual(["Andrew Multilingual · Male", "Aria · Female"]);
    expect(labelsIn("google/en-US")).toEqual(["Flare · Female", "Glow · Male"]);
    for (const { id, provider } of catalog.languages) {
      expect(catalog.voicesIn(id).map(item => voiceProvider(item.name))).toEqual(
        catalog.voicesIn(id).map(() => provider)
      );
    }
  });

  it("names the accent of a voice that reads any language", () => {
    expect(labelsIn("google/mul")).toHaveLength(10);
    expect(labelsIn("google/mul")).toContain("Capella · Female · UK accent");
    expect(labelsIn("google/mul")).toContain("Orbit · Male · US accent");
    expect(labelsIn("google/en-GB")).toEqual(["Polaris · Female"]);
  });

  it("knows the row of a listed voice", () => {
    expect(catalog.groupOf(name("en-GB-SoniaNeural"))).toBe("microsoft/en-GB");
    expect(catalog.groupOf(name("google-Orbit"))).toBe("google/mul");
    expect(catalog.groupOf(name("xx-XX-NobodyNeural"))).toBeUndefined();
  });
});
