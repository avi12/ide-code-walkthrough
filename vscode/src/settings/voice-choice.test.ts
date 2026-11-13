import type { Voice, VoiceName } from "@ide-code-walkthrough/shared";
import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";

import { voiceChoices } from "./voice-choice.ts";

function voice({ shortName, locale, gender }: { shortName: string; locale: string; gender: string }) {
  return {
    shortName: brand<VoiceName>(shortName),
    locale,
    gender
  } satisfies Voice;
}

const voices = [
  voice({
    shortName: "fr-FR-DeniseNeural",
    locale: "fr-FR",
    gender: "Female"
  }),
  voice({
    shortName: "en-US-AriaNeural",
    locale: "en-US",
    gender: "Female"
  }),
  voice({
    shortName: "en-US-AndrewMultilingualNeural",
    locale: "en-US",
    gender: "Male"
  }),
  voice({
    shortName: "he-IL-AvriNeural",
    locale: "he-IL",
    gender: "Male"
  })
];
const aria = brand<VoiceName>("en-US-AriaNeural");

describe("voice choices", () => {
  const choices = voiceChoices(voices);

  it("lists the current voice's language first, marked, the rest by name", () => {
    const languages = choices.languages(aria);
    expect(languages.map(language => language.locale)).toEqual(["en-US", "fr-FR", "he-IL"]);
    expect(languages[0]).toMatchObject({
      label: "English (United States)",
      description: "current"
    });
    expect(languages[1]?.description).toBeUndefined();
  });

  it("lists a language's voices by name with gender, marking the current one", () => {
    const listed = choices.voicesIn("en-US", aria);
    expect(listed.map(item => item.label)).toEqual(["Andrew Multilingual · Male", "Aria · Female"]);
    expect(listed[1]?.description).toBe("current · en-US-AriaNeural");
    expect(listed[0]?.description).toBe("en-US-AndrewMultilingualNeural");
  });

  it("knows no language for a voice the service did not list", () => {
    expect(choices.localeOf(brand<VoiceName>("xx-YY-NobodyNeural"))).toBeUndefined();
    expect(choices.languages(brand<VoiceName>("xx-YY-NobodyNeural"))[0]?.description).toBeUndefined();
  });
});
