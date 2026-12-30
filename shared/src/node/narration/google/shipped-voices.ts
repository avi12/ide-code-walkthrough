import { translate } from "@/shared/src/i18n/index.ts";
import type { MessageKey } from "@/shared/src/i18n/index.ts";
import { ANY_LANGUAGE, DESCRIPTION_SEPARATOR, VoiceAccent, VoiceGender } from "@/shared/src/narration/speech/types.ts";
import { VOICE_PREFIXES } from "@/shared/src/narration/speech/voice-provider.ts";
import { serverVoiceSchema } from "@/shared/src/node/narration/voice-lists/server-voice.ts";

interface ShippedVoice {
  readonly serverId: string;
  readonly name: string;
  readonly gender: VoiceGender;
  /** How Google says it sounds; it says nothing of some. */
  readonly sound: readonly MessageKey[];
  readonly accent?: VoiceAccent;
}

/** Google's own list as it was in December 2026. */
const VOICES: readonly ShippedVoice[] = [
  {
    serverId: "ursa",
    name: "Ursa",
    gender: VoiceGender.FEMALE,
    sound: ["voice_mood_engaged", "voice_pitch_middle"]
  },
  {
    serverId: "nova",
    name: "Nova",
    gender: VoiceGender.MALE,
    sound: ["voice_mood_calm", "voice_pitch_middle"]
  },
  {
    serverId: "pegasus",
    name: "Pegasus",
    gender: VoiceGender.MALE,
    sound: ["voice_mood_engaged", "voice_pitch_deeper"]
  },
  {
    serverId: "vega",
    name: "Vega",
    gender: VoiceGender.FEMALE,
    sound: ["voice_mood_bright", "voice_pitch_higher"]
  },
  {
    serverId: "eclipse",
    name: "Eclipse",
    gender: VoiceGender.FEMALE,
    sound: ["voice_mood_energetic", "voice_pitch_middle"]
  },
  {
    serverId: "orion",
    name: "Orion",
    gender: VoiceGender.MALE,
    sound: ["voice_mood_bright", "voice_pitch_deeper"]
  },
  {
    serverId: "orbit",
    name: "Orbit",
    gender: VoiceGender.MALE,
    sound: ["voice_mood_energetic", "voice_pitch_deeper"]
  },
  {
    serverId: "capella",
    name: "Capella",
    gender: VoiceGender.FEMALE,
    sound: ["voice_mood_serene", "voice_pitch_higher"],
    accent: VoiceAccent.BRITISH
  },
  {
    serverId: "lyra",
    name: "Lyra",
    gender: VoiceGender.FEMALE,
    sound: ["voice_mood_bright", "voice_pitch_higher"]
  },
  {
    serverId: "dipper",
    name: "Dipper",
    gender: VoiceGender.MALE,
    sound: ["voice_mood_engaged", "voice_pitch_deeper"]
  },
  {
    serverId: "E20",
    name: "Flare",
    gender: VoiceGender.FEMALE,
    sound: [],
    accent: VoiceAccent.AMERICAN
  },
  {
    serverId: "E22",
    name: "Polaris",
    gender: VoiceGender.FEMALE,
    sound: [],
    accent: VoiceAccent.BRITISH
  },
  {
    serverId: "E5",
    name: "Glow",
    gender: VoiceGender.MALE,
    sound: [],
    accent: VoiceAccent.AMERICAN
  }
];

/** Google's voices for a listener who isn't signed in: the voices speak for anybody, and only Google's list needs one. */
export function shippedGoogleVoices() {
  return VOICES.map(({ name, sound, ...voice }) =>
    serverVoiceSchema.parse({
      ...voice,
      shortName: `${VOICE_PREFIXES.google}${name}`,
      locale: ANY_LANGUAGE,
      description: sound.map(word => translate(word)).join(DESCRIPTION_SEPARATOR) || undefined
    })
  );
}
