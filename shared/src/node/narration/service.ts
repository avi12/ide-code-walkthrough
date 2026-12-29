import type {
  NarrationRequest,
  SynthesisOutcome,
  VoiceListing,
  VoiceListResult,
  VoiceProvider
} from "@/shared/src/narration/index.ts";
import { SynthesisKind, VoiceListKind } from "@/shared/src/narration/speech/types.ts";
import { voiceProvider, voiceProviderSchema } from "@/shared/src/narration/speech/voice-provider.ts";
import { errorText } from "@/shared/src/text.ts";

import { createNarrationEngines } from "./engine.ts";
import type { NarrationEngine, NarrationEngines } from "./engine.ts";

const MAX_CACHED_CLIPS = 64;

export interface NarrationService {
  /** Failures are values, never exceptions; identical requests (text, voice, rate) share one synthesis. */
  narrate(request: NarrationRequest): Promise<SynthesisOutcome>;
  voices(): Promise<VoiceListing>;
  /** Drops the clips a company spoke: its account changed, and another one may speak in another voice. */
  forgetClips(provider: VoiceProvider): void;
}

interface CachedClip {
  readonly provider: VoiceProvider;
  readonly outcome: Promise<SynthesisOutcome>;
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
        reason: errorText(error)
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
  const clips = new Map<string, CachedClip>();

  async function synthesize(request: NarrationRequest) {
    try {
      return await engines[voiceProvider(request.voice)].speak({ request });
    } catch (error) {
      return {
        kind: SynthesisKind.FAILED,
        reason: errorText(error)
      } satisfies SynthesisOutcome;
    }
  }

  function narrate(request: NarrationRequest) {
    const key = cacheKey(request);
    const cached = clips.get(key);
    if (cached !== undefined) {
      return cached.outcome;
    }

    const pending = synthesize(request);
    clips.set(key, {
      provider: voiceProvider(request.voice),
      outcome: pending
    });
    void pending.then(outcome => {
      const isFailedClipKept = outcome.kind === SynthesisKind.FAILED && clips.get(key)?.outcome === pending;
      if (isFailedClipKept) {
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

  function forgetClips(provider: VoiceProvider) {
    for (const [key, clip] of clips) {
      if (clip.provider === provider) {
        clips.delete(key);
      }
    }
  }

  return {
    narrate,
    voices,
    forgetClips
  } satisfies NarrationService;
}
