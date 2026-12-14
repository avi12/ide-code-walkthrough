import type { Result } from "@/shared/src/brand.ts";
import { brand, fail, ok } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import {
  DEFAULT_VOICE,
  MAX_RATE_PERCENT,
  MIN_RATE_PERCENT,
  NORMAL_RATE,
  ratePercent
} from "@/shared/src/walkthrough/model/brands.ts";
import type { RatePercent } from "@/shared/src/walkthrough/model/brands.ts";

export { DEFAULT_VOICE };
export type { RatePercent };

export const RATE_MINIMUM = MIN_RATE_PERCENT;
export const RATE_MAXIMUM = MAX_RATE_PERCENT;
export const RATE_NORMAL = NORMAL_RATE;

export function toRatePercent(value: number) {
  const rate = ratePercent(value);
  return (
    rate === undefined ? fail(`Rate ${value} is outside ${RATE_MINIMUM}..${RATE_MAXIMUM}`) : ok(rate)
  ) satisfies Result<RatePercent>;
}

export function toVoiceName(value: string) {
  return (
    value.trim() === "" ? fail("A voice name is never blank") : ok(brand<VoiceName>(value))
  ) satisfies Result<VoiceName>;
}

/** When a spoken word starts, in milliseconds from the clip's start, and where it sits in the narrated text. */
export interface WordBoundary {
  readonly offsetMilliseconds: number;
  readonly durationMilliseconds: number;
  readonly text: string;
  readonly textOffset: number;
}

export interface NarrationClip {
  readonly mimeType: "audio/mpeg";
  readonly audio: Uint8Array;
  readonly words: readonly WordBoundary[];
}

export interface NarrationRequest {
  readonly text: string;
  readonly voice: VoiceName;
  readonly rate: RatePercent;
}

/** A word as the service reports it: offsets in 100 ns ticks from the start of its own request's audio. */
export interface SpokenWord {
  readonly offsetTicks: number;
  readonly durationTicks: number;
  readonly text: string;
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

/** One entry of the service's voice list, under the field names it documents. */
export interface Voice {
  readonly shortName: VoiceName;
  readonly locale: string;
  readonly gender: string;
}

export const SynthesisKind = {
  SPOKEN: "spoken",
  FAILED: "failed"
} as const;

export type SynthesisOutcome =
  | {
      readonly kind: typeof SynthesisKind.SPOKEN;
      readonly clip: NarrationClip;
      readonly voice: VoiceName;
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
    }
  | {
      readonly kind: typeof VoiceListKind.FAILED;
      readonly reason: string;
    };
