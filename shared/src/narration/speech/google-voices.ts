// Ported from avi/reverse-engineer-edge-tts/src/lib/google-tts/google-voices.ts (see research/gemini.md there)
import { z } from "zod";

import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";

import { ANY_LANGUAGE, VoiceAccent, VoiceGender } from "./types.ts";
import type { Voice } from "./types.ts";

/** Gemini's voices by the names it shows; its own list needs a signed-in page, so it is written out here. */
export const GoogleVoice = {
  POLARIS: "google-Polaris",
  FLARE: "google-Flare",
  GLOW: "google-Glow",
  CAPELLA: "google-Capella",
  DIPPER: "google-Dipper",
  ECLIPSE: "google-Eclipse",
  LYRA: "google-Lyra",
  NOVA: "google-Nova",
  ORBIT: "google-Orbit",
  ORION: "google-Orion",
  PEGASUS: "google-Pegasus",
  URSA: "google-Ursa",
  VEGA: "google-Vega"
} as const;
export const googleVoiceSchema = z.enum(GoogleVoice);
export type GoogleVoice = z.infer<typeof googleVoiceSchema>;

interface GoogleVoiceFacts {
  /** What the speech server calls it; for an id it does not know it quietly reads in a voice of its own choosing. */
  readonly serverId: string;
  readonly gender: VoiceGender;
  /** Measured from the sound: the server calls every one of them en-US. */
  readonly accent: VoiceAccent;
  /** The others find the language out from the text; for these the server swaps in another voice. */
  readonly isEnglishOnly: boolean;
}

const GOOGLE_VOICE_FACTS = {
  [GoogleVoice.POLARIS]: {
    serverId: "E22",
    gender: VoiceGender.FEMALE,
    accent: VoiceAccent.BRITISH,
    isEnglishOnly: true
  },
  [GoogleVoice.FLARE]: {
    serverId: "E20",
    gender: VoiceGender.FEMALE,
    accent: VoiceAccent.AMERICAN,
    isEnglishOnly: true
  },
  [GoogleVoice.GLOW]: {
    serverId: "E5",
    gender: VoiceGender.MALE,
    accent: VoiceAccent.AMERICAN,
    isEnglishOnly: true
  },
  [GoogleVoice.CAPELLA]: {
    serverId: "capella",
    gender: VoiceGender.FEMALE,
    accent: VoiceAccent.BRITISH,
    isEnglishOnly: false
  },
  [GoogleVoice.DIPPER]: {
    serverId: "dipper",
    gender: VoiceGender.MALE,
    accent: VoiceAccent.AMERICAN,
    isEnglishOnly: false
  },
  [GoogleVoice.ECLIPSE]: {
    serverId: "eclipse",
    gender: VoiceGender.FEMALE,
    accent: VoiceAccent.AMERICAN,
    isEnglishOnly: false
  },
  [GoogleVoice.LYRA]: {
    serverId: "lyra",
    gender: VoiceGender.FEMALE,
    accent: VoiceAccent.AMERICAN,
    isEnglishOnly: false
  },
  [GoogleVoice.NOVA]: {
    serverId: "nova",
    gender: VoiceGender.MALE,
    accent: VoiceAccent.AMERICAN,
    isEnglishOnly: false
  },
  [GoogleVoice.ORBIT]: {
    serverId: "orbit",
    gender: VoiceGender.MALE,
    accent: VoiceAccent.AMERICAN,
    isEnglishOnly: false
  },
  [GoogleVoice.ORION]: {
    serverId: "orion",
    gender: VoiceGender.MALE,
    accent: VoiceAccent.AMERICAN,
    isEnglishOnly: false
  },
  [GoogleVoice.PEGASUS]: {
    serverId: "pegasus",
    gender: VoiceGender.MALE,
    accent: VoiceAccent.AMERICAN,
    isEnglishOnly: false
  },
  [GoogleVoice.URSA]: {
    serverId: "ursa",
    gender: VoiceGender.FEMALE,
    accent: VoiceAccent.AMERICAN,
    isEnglishOnly: false
  },
  [GoogleVoice.VEGA]: {
    serverId: "vega",
    gender: VoiceGender.FEMALE,
    accent: VoiceAccent.AMERICAN,
    isEnglishOnly: false
  }
} as const satisfies Record<GoogleVoice, GoogleVoiceFacts>;

export function googleServerId(voice: GoogleVoice) {
  return GOOGLE_VOICE_FACTS[voice].serverId;
}

export const GOOGLE_VOICES = googleVoiceSchema.options.map(name => {
  const { gender, accent, isEnglishOnly } = GOOGLE_VOICE_FACTS[name];
  return {
    shortName: brand<VoiceName>(name),
    locale: isEnglishOnly ? accent : ANY_LANGUAGE,
    gender,
    accent
  } satisfies Voice;
});
