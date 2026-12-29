import { googleVoiceSchema } from "@/shared/src/node/narration/google/voice-list.ts";

/** A few of Google's voices, as its list has them. */
export const GOOGLE_VOICES = googleVoiceSchema.array().parse([
  {
    serverId: "E22",
    shortName: "google-Polaris",
    locale: "mul",
    gender: "Female"
  },
  {
    serverId: "dipper",
    shortName: "google-Dipper",
    locale: "mul",
    gender: "Male",
    description: "Engaged · Deeper voice"
  },
  {
    serverId: "orbit",
    shortName: "google-Orbit",
    locale: "mul",
    gender: "Male",
    description: "Energetic · Deeper voice"
  },
  {
    serverId: "E5",
    shortName: "google-Glow",
    locale: "mul",
    gender: "Male"
  }
]);
