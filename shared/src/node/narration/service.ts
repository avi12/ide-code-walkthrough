import type {
  NarrationRequest,
  SynthesisOutcome,
  VoiceListing,
  VoiceListResult,
  VoiceProvider
} from "@/shared/src/narration/index.ts";
import { SynthesisKind, VoiceListKind } from "@/shared/src/narration/speech/types.ts";
import { voiceProvider, voiceProviderSchema } from "@/shared/src/narration/speech/voice-provider.ts";

import { createNarrationEngines } from "./engine.ts";
import type { NarrationEngine, NarrationEngines } from "./engine.ts";

const MAX_CACHED_CLIPS = 64;

export const NarrationOutcomeKind = {
  READY: "ready",
  SPOKEN: "spoken",
  FAILED: "failed"
} as const;

export type NarrationOutcome =
  | {
      readonly kind: typeof NarrationOutcomeKind.READY;
      readonly outcome: Extract<SynthesisOutcome, { kind: typeof NarrationOutcomeKind.SPOKEN }>;
    }
  | {
      readonly kind: typeof NarrationOutcomeKind.FAILED;
      readonly message: string;
    };

export interface NarrationService {
  /** Failures are values, never exceptions; identical requests (text, voice, rate) share one synthesis. */
  narrate(request: NarrationRequest): Promise<NarrationOutcome>;
  voices(): Promise<VoiceListing>;
}

function cacheKey(request: NarrationRequest) {
  return JSON.stringify([request.text, request.voice, request.rate]);
}

/** A company whose list cannot be had takes nothing away from the others. */
async function listVoices({ provider, engine }: { provider: VoiceProvider; engine: NarrationEngine }) {
  const result = await engine.voiceList().catch(
    (error: unknown) =>
      ({
        kind: VoiceListKind.FAILED,
        reason: error instanceof Error ? error.message : String(error)
      }) satisfies VoiceListResult
  );
  return (
    result.kind === VoiceListKind.VOICES
      ? {
          voices: result.voices,
          unavailable: []
        }
      : {
          voices: [],
          unavailable: [provider]
        }
  ) satisfies VoiceListing;
}

/** Narrates text through the engine of the voice's company, remembering the most recent successful clips. */
export function createNarrationService(engines: NarrationEngines = createNarrationEngines()) {
  const clips = new Map<string, Promise<NarrationOutcome>>();

  async function synthesize(request: NarrationRequest) {
    try {
      const outcome = await engines[voiceProvider(request.voice)].speak({ request });
      return (
        outcome.kind === SynthesisKind.SPOKEN
          ? {
              kind: NarrationOutcomeKind.READY,
              outcome
            }
          : {
              kind: NarrationOutcomeKind.FAILED,
              message: outcome.reason
            }
      ) satisfies NarrationOutcome;
    } catch (error) {
      return {
        kind: NarrationOutcomeKind.FAILED,
        message: error instanceof Error ? error.message : String(error)
      } satisfies NarrationOutcome;
    }
  }

  function narrate(request: NarrationRequest) {
    const key = cacheKey(request);
    const cached = clips.get(key);
    if (cached !== undefined) {
      return cached;
    }

    const pending = synthesize(request);
    clips.set(key, pending);
    void pending.then(outcome => {
      if (outcome.kind === NarrationOutcomeKind.FAILED) {
        clips.delete(key);
      }
    });
    const oldest = clips.keys().next().value;
    const isOverCapacity = clips.size > MAX_CACHED_CLIPS && oldest !== undefined;
    if (isOverCapacity) {
      clips.delete(oldest);
    }

    return pending;
  }

  async function voices() {
    const listings = await Promise.all(
      voiceProviderSchema.options.map(provider =>
        listVoices({
          provider,
          engine: engines[provider]
        })
      )
    );
    return {
      voices: listings.flatMap(listing => listing.voices),
      unavailable: listings.flatMap(listing => listing.unavailable)
    } satisfies VoiceListing;
  }

  return {
    narrate,
    voices
  } satisfies NarrationService;
}
