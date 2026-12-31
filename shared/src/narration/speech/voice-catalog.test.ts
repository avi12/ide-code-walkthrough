import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import { GOOGLE_VOICES } from "@/shared/src/testing/google-voices.ts";

import { DEFAULT_VOICE } from "./types.ts";
import type { Voice, VoiceGender, VoiceListing } from "./types.ts";
import { createVoiceCatalog, personName } from "./voice-catalog.ts";
import type { VoiceGroupId } from "./voice-catalog.ts";
import { ACCOUNT_VOICE, voiceProvider } from "./voice-provider.ts";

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
  signedIn: []
});
function labelsIn(group: string) {
  return catalog.voicesIn(brand<VoiceGroupId>(group)).map(item => item.label);
}

describe("personName", () => {
  it("is the person in a voice's name", () => {
    expect(personName(name("en-US-AndrewMultilingualNeural"))).toBe("Andrew Multilingual");
    expect(personName(name("zh-CN-liaoning-XiaobeiNeural"))).toBe("Xiaobei");
  });
});

describe("VoiceCatalog", () => {
  it("names and sorts languages, one row for each company", () => {
    expect(catalog.languages.map(language => language.label)).toEqual([
      "Any language",
      "English (United Kingdom)",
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
        groups: ["google/mul"]
      },
      {
        label: "Anthropic",
        isAnyLanguage: false,
        groups: []
      },
      {
        label: "OpenAI",
        isAnyLanguage: false,
        groups: []
      }
    ]);
  });

  it("starts a company with the default voice when it is its own, otherwise with its first", () => {
    expect(catalog.firstVoiceOf("microsoft")).toBe(DEFAULT_VOICE);
    expect(catalog.firstVoiceOf("google")).toBe("google-Dipper");
  });

  it("shows the name the company gives, and no gender where it names none", () => {
    const named = createVoiceCatalog({
      voices: [
        {
          shortName: name("claude-he-a"),
          displayName: "Noa",
          locale: "he"
        }
      ],
      signedIn: []
    });
    expect(named.voicesIn(brand<VoiceGroupId>("claude/he")).map(({ label }) => label)).toEqual(["Noa"]);
  });

  it("starts a company with a voice of the listener's language, not the first in its list", () => {
    const several = createVoiceCatalog({
      voices: [
        voice({
          shortName: "claude-ar-a",
          locale: "ar"
        }),
        voice({
          shortName: "claude-airy",
          locale: "en"
        })
      ],
      signedIn: []
    });
    expect(several.firstVoiceOf("claude")).toBe("claude-airy");
  });

  it("starts OpenAI with the account's own voice, under a name that does not set one", () => {
    const openAi = createVoiceCatalog({
      voices: [
        {
          shortName: name("chatgpt-fathom"),
          displayName: "Arbor",
          locale: "mul"
        },
        {
          shortName: name("chatgpt-juniper"),
          displayName: "Juniper",
          locale: "mul",
          isAccountVoice: true
        }
      ],
      signedIn: []
    });
    expect(openAi.firstVoiceOf("chatgpt")).toBe("chatgpt-juniper");
    expect(openAi.startingNameOf("chatgpt")).toBe(ACCOUNT_VOICE);
    expect(openAi.voiceInUse(ACCOUNT_VOICE)).toBe("chatgpt-juniper");
    expect(openAi.voiceInUse(name("chatgpt-fathom"))).toBe("chatgpt-fathom");
    expect(catalog.startingNameOf("chatgpt")).toBeUndefined();
    expect(catalog.startingNameOf("google")).toBe(catalog.firstVoiceOf("google"));
  });

  it("puts the company's first voice in the place of one it lists no more", () => {
    expect(catalog.voiceInUse(name("google-Gone"))).toBe(catalog.firstVoiceOf("google"));
    expect(catalog.voiceInUse(name("en-US-AriaNeural"))).toBe("en-US-AriaNeural");
  });

  it("leaves a voice as it is while its company's list cannot be had", () => {
    const offline = createVoiceCatalog({
      voices: GOOGLE_VOICES,
      signedIn: []
    });
    expect(offline.voiceInUse(name("en-US-AriaNeural"))).toBe("en-US-AriaNeural");
  });

  it("keeps a company whose voices could not be listed, with nothing to pick", () => {
    const offline = createVoiceCatalog({
      voices: GOOGLE_VOICES,
      signedIn: []
    });
    expect(offline.companies.map(({ provider, languages }) => [provider, languages.length])).toEqual([
      ["microsoft", 0],
      ["google", 1],
      ["claude", 0],
      ["chatgpt", 0]
    ]);
    expect(offline.firstVoiceOf("microsoft")).toBeUndefined();
  });

  it("needs Google's account for the first list only, and Claude's for its voices", () => {
    function accountsWith(voices: VoiceListing["voices"]) {
      const { companies } = createVoiceCatalog({
        voices,
        signedIn: []
      });
      return Object.fromEntries(companies.map(({ provider, account }) => [provider, account]));
    }
    expect(accountsWith([])).toEqual({
      microsoft: "none",
      google: "required",
      claude: "required",
      chatgpt: "required"
    });
    expect(accountsWith(GOOGLE_VOICES)).toMatchObject({
      google: "optional",
      claude: "required"
    });
  });

  it("says that Google's voices need no account when only their list is missing", () => {
    function noteWith(voices: VoiceListing["voices"]) {
      const { companies } = createVoiceCatalog({
        voices,
        signedIn: []
      });
      return companies.find(({ provider }) => provider === "google")?.signInNote;
    }
    expect(noteWith([])).toBe(translate("voices_no_public_list_note", "Google"));
    expect(noteWith(GOOGLE_VOICES)).toBe(translate("voices_optional_sign_in_note", "Google"));
  });

  it("lists only one company's voices under a row, so picking a language never changes the company", () => {
    expect(labelsIn("microsoft/en-US")).toEqual(["Andrew Multilingual · Male", "Aria · Female"]);
    for (const { id, provider } of catalog.languages) {
      expect(catalog.voicesIn(id).map(item => voiceProvider(item.name))).toEqual(
        catalog.voicesIn(id).map(() => provider)
      );
    }
  });

  it("describes a voice in the words of its company", () => {
    expect(labelsIn("google/mul")).toEqual([
      "Dipper · Male · Engaged · Deeper voice",
      "Glow · Male",
      "Orbit · Male · Energetic · Deeper voice",
      "Polaris · Female"
    ]);
  });

  it("knows the row of a listed voice", () => {
    expect(catalog.groupOf(name("en-GB-SoniaNeural"))).toBe("microsoft/en-GB");
    expect(catalog.groupOf(name("google-Orbit"))).toBe("google/mul");
    expect(catalog.groupOf(name("xx-XX-NobodyNeural"))).toBeUndefined();
  });
});
