import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { Voice, VoiceGender, VoiceGroupId, VoiceListing, VoiceName } from "@/shared/src/index.ts";

import { voiceChoices } from "./voice-choice.ts";

function voice({ shortName, locale, gender }: { shortName: string; locale: string; gender: VoiceGender }) {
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

function choicesOf(signedIn: VoiceListing["signedIn"] = []) {
  return voiceChoices({
    listing: {
      voices,
      signedIn
    },
    current: aria
  });
}

describe("voice choices", () => {
  it("offers every provider, saying which is in use and which needs a sign-in", () => {
    expect(choicesOf(["chatgpt"]).providers()).toEqual([
      {
        label: "Microsoft",
        provider: "microsoft",
        account: "none",
        hasVoices: true,
        description: "in use"
      },
      {
        label: "Google",
        provider: "google",
        account: "required",
        hasVoices: false,
        description: "Sign in to Google to use its voices",
        detail: expect.stringContaining("Google's voices need no account")
      },
      {
        label: "Anthropic",
        provider: "claude",
        account: "required",
        hasVoices: false,
        description: "Sign in to Anthropic to use its voices",
        detail: expect.stringContaining("Anthropic's own sign-in")
      },
      {
        label: "OpenAI",
        provider: "chatgpt",
        account: "signedIn",
        hasVoices: false
      }
    ]);
  });

  it("lists only that provider's languages, the one in use first and marked", () => {
    expect(choicesOf().languages("google")).toEqual([]);
    const languages = choicesOf().languages("microsoft");
    expect(languages.map(language => language.group)).toEqual([
      "microsoft/en-US",
      "microsoft/fr-FR",
      "microsoft/he-IL"
    ]);
    expect(languages.map(language => language.description)).toEqual(["in use", undefined, undefined]);
  });

  it("lists a language's voices by name with gender, marking the one in use", () => {
    const listed = choicesOf().voicesIn(brand<VoiceGroupId>("microsoft/en-US"));
    expect(listed.map(({ label, description }) => [label, description])).toEqual([
      ["Andrew Multilingual · Male", undefined],
      ["Aria · Female", "in use"]
    ]);
  });
});
