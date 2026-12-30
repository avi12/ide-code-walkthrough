import { z } from "zod";

import { voiceNameSchema } from "@/shared/src/model.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import type { RatePercent } from "@/shared/src/walkthrough/model/brands.ts";

import { voiceProviderSchema } from "./voice-provider.ts";

export { DEFAULT_VOICE, NORMAL_RATE } from "@/shared/src/walkthrough/model/brands.ts";
export type { RatePercent };

/** When a spoken word starts, in milliseconds from the clip's start, and where it sits in the narrated text. */
export interface WordBoundary {
  readonly offsetMilliseconds: number;
  readonly durationMilliseconds: number;
  readonly text: string;
  readonly textOffset: number;
}

/** What a clip's audio is: the services' own mp3, or wav for one whose speed is changed after it was spoken. */
export const AudioFormat = {
  MP3: "audio/mpeg",
  WAV: "audio/wav"
} as const;
export const audioFormatSchema = z.enum(AudioFormat);
export type AudioFormat = z.infer<typeof audioFormatSchema>;

export interface NarrationClip {
  readonly mimeType: AudioFormat;
  readonly audio: Uint8Array;
  readonly words: readonly WordBoundary[];
}

export interface NarrationRequest {
  readonly text: string;
  readonly voice: VoiceName;
  readonly rate: RatePercent;
}

/** A word as a service reports it: offsets in 100 ns ticks from the start of its own request's audio. */
export interface SpokenWord {
  readonly offsetTicks: number;
  readonly durationTicks: number;
  readonly text: string;
  /** Where it sits in its chunk's text, from a service that says so; otherwise it is looked up. */
  readonly chunkOffset?: number;
}

/** A piece of the narrated text sent in one request, and where it starts in the whole text. */
export interface TextChunk {
  readonly text: string;
  readonly start: number;
}

/** What one request returned: its chunk, the mp3 bytes and the words with their own-request offsets. */
export interface SpokenChunk {
  readonly chunk: TextChunk;
  readonly audio: Uint8Array;
  readonly words: readonly SpokenWord[];
}

export const VoiceGender = {
  FEMALE: "Female",
  MALE: "Male"
} as const;
export const voiceGenderSchema = z.enum(VoiceGender);
export type VoiceGender = z.infer<typeof voiceGenderSchema>;

/** The English a voice speaks, by its sound; "unclear" is one that was listened to and does not tell. */
export const VoiceAccent = {
  BRITISH: "british",
  AMERICAN: "american",
  UNCLEAR: "unclear"
} as const;
export const voiceAccentSchema = z.enum(VoiceAccent);
export type VoiceAccent = z.infer<typeof voiceAccentSchema>;

/** A language as the companies write it: "he", "es-419", "zh-CN-shaanxi". */
export const languageTagSchema = z.string().regex(/^[a-z]{2,3}(?:-[\da-z]{2,8})*$/iu);

/** What ISO 639-2 calls "multiple languages": the locale of a voice that reads whichever the text is in. */
export const ANY_LANGUAGE = "mul";

/** What stands between the words of a description, as Google puts its own together. */
export const DESCRIPTION_SEPARATOR = " · ";

/** A voice that can be picked; its name says whose it is (`voiceProvider`). */
export const voiceSchema = z.object({
  shortName: voiceNameSchema,
  /** What it is called; undefined where the name above says it. */
  displayName: z.string().optional(),
  locale: languageTagSchema,
  /** Undefined when the service names none. */
  gender: voiceGenderSchema.optional(),
  /** How it sounds, in the company's own words: "Energetic · Deeper voice". */
  description: z.string().optional(),
  /** Heard, where the company has no words for the voice. */
  accent: voiceAccentSchema.optional(),
  /** Set on the one the listener's account reads in now, at a company that keeps one voice for the whole account. */
  isAccountVoice: z.boolean().optional()
});
export type Voice = z.infer<typeof voiceSchema>;

/** Every voice there is to pick, and the companies the listener is signed in to. One whose list could not be had has none. */
export const voiceListingSchema = z.object({
  voices: z.array(voiceSchema).readonly(),
  signedIn: z.array(voiceProviderSchema).readonly()
});
export type VoiceListing = z.infer<typeof voiceListingSchema>;

export const SynthesisKind = {
  SPOKEN: "spoken",
  FAILED: "failed"
} as const;

export type SynthesisOutcome =
  | {
      readonly kind: typeof SynthesisKind.SPOKEN;
      readonly clip: NarrationClip;
    }
  | {
      readonly kind: typeof SynthesisKind.FAILED;
      readonly reason: string;
    };

export const VoiceListKind = {
  VOICES: "voices",
  FAILED: "failed"
} as const;

export type VoiceListResult =
  | {
      readonly kind: typeof VoiceListKind.VOICES;
      readonly voices: readonly Voice[];
      /** Whether they were listed for the listener's account there. */
      readonly isSignedIn: boolean;
    }
  | {
      readonly kind: typeof VoiceListKind.FAILED;
      readonly reason: string;
    };
