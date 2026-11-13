import type { Voice, VoiceName } from "@ide-code-walkthrough/shared";
import { describe, expect, it } from "vitest";

import { voiceChoices } from "./voice-choice.ts";

function voice({ shortName, locale, gender }: { shortName: string; locale: string; gender: string }) {
  return {
    shortName: shortName as VoiceName,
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
const aria = "en-US-AriaNeural" as VoiceName;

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
    expect(choices.localeOf("xx-YY-NobodyNeural" as VoiceName)).toBeUndefined();
    expect(choices.languages("xx-YY-NobodyNeural" as VoiceName)[0]?.description).toBeUndefined();
  });
});
