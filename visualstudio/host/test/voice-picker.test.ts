import { DEFAULT_VOICE, voiceName } from "@ide-code-walkthrough/shared";
import type { Voice, VoiceListing } from "@ide-code-walkthrough/shared";
import { setLocale } from "@ide-code-walkthrough/shared/i18n";
import { beforeEach, describe, expect, it } from "vitest";

import { voicePicker } from "@/visualstudio/host/src/host/voice-picker.ts";
import type { PickerStep } from "@/visualstudio/host/src/host/voice-picker.ts";

function voice({ name, ...rest }: Omit<Voice, "shortName"> & { name: string }) {
  const shortName = voiceName(name);
  if (shortName === undefined) {
    throw new Error(`Not a voice name: ${name}`);
  }

  return {
    shortName,
    ...rest
  } satisfies Voice;
}

const guy = voice({
  name: "en-US-GuyNeural",
  locale: "en-US",
  gender: "Male",
  description: "Passion"
});
const aria = voice({
  name: DEFAULT_VOICE,
  locale: "en-US",
  gender: "Female"
});
const denise = voice({
  name: "fr-FR-DeniseNeural",
  locale: "fr-FR",
  gender: "Female"
});
const orbit = voice({
  name: "google-Orbit",
  locale: "mul",
  gender: "Male",
  description: "Energetic · Deeper voice"
});
const listing = {
  voices: [guy, aria, denise, orbit],
  unavailable: ["claude", "chatgpt"]
} satisfies VoiceListing;

/** The list that follows the option labelled `label`. */
function after({ step, label }: { step: PickerStep; label: string }) {
  const next = step.options.find(option => option.label === label)?.next;
  if (!next) {
    throw new Error(`Nothing follows ${label}`);
  }

  return next;
}

function labels(step: PickerStep) {
  return step.options.map(option => option.label);
}

beforeEach(() => {
  setLocale("en");
});

describe("voicePicker", () => {
  it("asks for the provider first, the one in use selected", () => {
    const step = voicePicker({
      listing,
      current: orbit.shortName
    });
    expect(labels(step)).toEqual(["Microsoft", "Google", "Anthropic", "OpenAI"]);
    expect(step.current).toBe("google");
    expect(step.isFilterable).toBe(false);
  });

  it("asks for the language of a provider with several, then lists that language's voices alone", () => {
    const languages = after({
      step: voicePicker({
        listing,
        current: guy.shortName
      }),
      label: "Microsoft"
    });
    expect(labels(languages)).toEqual(["English (United States)", "French (France)"]);
    expect(languages.current).toBe(languages.options[0]?.value);

    const voices = after({
      step: languages,
      label: "English (United States)"
    });
    expect(labels(voices)).toEqual(["Aria · Female", "Guy · Male · Passion"]);
    expect(voices.current).toBe(guy.shortName);
    expect(voices.options.every(option => option.next === null && option.isAvailable)).toBe(true);
  });

  it("goes from a provider that reads any language straight to its voices", () => {
    const voices = after({
      step: voicePicker({
        listing,
        current: guy.shortName
      }),
      label: "Google"
    });
    expect(voices.options).toEqual([
      {
        value: orbit.shortName,
        label: "Orbit · Male · Energetic · Deeper voice",
        detail: "",
        isAvailable: true,
        next: null
      }
    ]);
    expect(voices.current).toBe(orbit.shortName);
  });

  it("skips the language of a provider with only one", () => {
    const voices = after({
      step: voicePicker({
        listing: {
          voices: [denise],
          unavailable: []
        },
        current: denise.shortName
      }),
      label: "Microsoft"
    });
    expect(labels(voices)).toEqual(["Denise · Female"]);
  });

  it("says a voice's language when one list holds several", () => {
    const voices = after({
      step: voicePicker({
        listing: {
          voices: [
            orbit,
            voice({
              name: "google-Nova",
              locale: "en"
            })
          ],
          unavailable: []
        },
        current: orbit.shortName
      }),
      label: "Google"
    });
    expect(voices.options.map(option => option.detail).sort()).toEqual(["Any language", "English"]);
  });

  it("starts another provider at the voice it would start with", () => {
    const languages = after({
      step: voicePicker({
        listing,
        current: orbit.shortName
      }),
      label: "Microsoft"
    });
    expect(
      after({
        step: languages,
        label: "English (United States)"
      }).current
    ).toBe(DEFAULT_VOICE);
  });

  it("still shows a provider without voices, and says why", () => {
    const { options } = voicePicker({
      listing: {
        voices: [],
        unavailable: ["microsoft", "google", "claude", "chatgpt"]
      },
      current: DEFAULT_VOICE
    });
    expect(options.map(({ detail }) => detail)).toEqual([
      "Couldn't get Microsoft's voices. Check the connection and try again.",
      "Sign in to Google to use its voices",
      "Sign in to Anthropic to use its voices",
      "Sign in to OpenAI to use its voices"
    ]);
    expect(options.some(option => option.isAvailable || option.next !== null)).toBe(false);
  });
});
