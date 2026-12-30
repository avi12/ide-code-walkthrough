import type { NarrationRequest, SynthesisOutcome, VoiceListing, VoiceProvider } from "@/shared/src/narration/index.ts";
import { SynthesisKind } from "@/shared/src/narration/speech/types.ts";
import { voiceProvider, voiceProviderSchema } from "@/shared/src/narration/speech/voice-provider.ts";
import { errorText } from "@/shared/src/text.ts";

import { createNarrationEngines } from "./engine.ts";
import type { NarrationEngines } from "./engine.ts";
import { failedOutcome } from "./voice-client.ts";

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

/** Narrates text through the engine of the voice's company, remembering the most recent successful clips. */
export function createNarrationService(engines: NarrationEngines = createNarrationEngines()) {
  const clips = new Map<string, CachedClip>();

  async function synthesize(request: NarrationRequest) {
    try {
      return await engines[voiceProvider(request.voice)].speak(request);
    } catch (error) {
      return failedOutcome(errorText(error));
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
      const isFailedClipKept = outcome.kind !== SynthesisKind.SPOKEN && clips.get(key)?.outcome === pending;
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
    const lists = await Promise.all(
      voiceProviderSchema.options.map(async provider => ({
        provider,
        // A company whose list cannot be had takes nothing away from the others
        list: await engines[provider].voiceList().catch(() => undefined)
      }))
    );
    return {
      voices: lists.flatMap(({ list }) => list?.voices ?? []),
      signedIn: lists.filter(({ list }) => list?.isSignedIn).map(({ provider }) => provider)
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
