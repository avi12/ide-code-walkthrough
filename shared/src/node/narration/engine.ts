import { translate } from "@/shared/src/i18n/index.ts";
import { assembleClip, splitIntoChunks, voiceFor } from "@/shared/src/narration/index.ts";
import type {
  NarrationRequest,
  SpokenChunk,
  SynthesisOutcome,
  Voice,
  VoiceListResult
} from "@/shared/src/narration/index.ts";
import { AudioFormat, SynthesisKind, VoiceListKind } from "@/shared/src/narration/speech/types.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";

import { assembleWavClip } from "./assemble-wav.ts";
import { createClaudeClient } from "./claude/client.ts";
import { clipAtRate } from "./clip-rate.ts";
import { createEdgeClient } from "./edge/client.ts";
import { createGoogleClient } from "./google/client.ts";
import { ChunkOutcomeKind } from "./voice-client.ts";
import type { VoiceClient } from "./voice-client.ts";

export interface NarrationEngine {
  speak({ request, signal }: { request: NarrationRequest; signal?: AbortSignal }): Promise<SynthesisOutcome>;
  voiceList(): Promise<VoiceListResult>;
}

function failed(reason: string) {
  return {
    kind: SynthesisKind.FAILED,
    reason
  } satisfies SynthesisOutcome;
}

/** Turns a text into one clip through a company's `client`: cut to its limits, spoken piece by piece, joined. */
export function createSpeechEngine(client: VoiceClient) {
  async function voicesOrUndefined() {
    const result = await client.voiceList();
    return (result.kind === VoiceListKind.VOICES ? result.voices : undefined) satisfies readonly Voice[] | undefined;
  }

  async function speak({ request, signal }: { request: NarrationRequest; signal?: AbortSignal }) {
    const chunks = splitIntoChunks({
      text: request.text,
      maxLength: client.maxChunkLength
    });
    if (chunks.length === 0) {
      return failed(translate("narration_no_text"));
    }

    const voice = await voiceFor({
      text: request.text,
      requested: request.voice,
      voices: voicesOrUndefined
    });
    const spoken: SpokenChunk[] = [];
    for (let first = 0; first < chunks.length; first += client.parallelRequests) {
      const batch = chunks.slice(first, first + client.parallelRequests);
      const answers = await Promise.all(
        batch.map(async chunk => ({
          chunk,
          outcome: await client.synthesize({
            text: chunk.text,
            voice,
            rate: request.rate,
            ...(signal === undefined ? {} : { signal })
          })
        }))
      );
      for (const { chunk, outcome } of answers) {
        if (outcome.kind !== ChunkOutcomeKind.SPOKEN) {
          return failed(outcome.reason);
        }

        spoken.push({
          chunk,
          audio: outcome.audio,
          words: outcome.words
        });
      }
    }
    const clip =
      client.audioFormat === AudioFormat.WAV
        ? assembleWavClip({
            text: request.text,
            chunks: spoken
          })
        : assembleClip({
            text: request.text,
            chunks: spoken,
            bitsPerSecond: client.bitsPerSecond
          });
    if (clip.audio.byteLength === 0) {
      return failed(translate("narration_no_audio", voice));
    }

    return {
      kind: SynthesisKind.SPOKEN,
      clip: client.isRateInAudio
        ? clip
        : await clipAtRate({
            clip,
            rate: request.rate
          }),
      voice
    } satisfies SynthesisOutcome;
  }

  return {
    speak,
    voiceList: () => client.voiceList()
  } satisfies NarrationEngine;
}

export function createEdgeEngine(options?: Parameters<typeof createEdgeClient>[0]) {
  return createSpeechEngine(createEdgeClient(options));
}

export function createGoogleEngine(options?: Parameters<typeof createGoogleClient>[0]) {
  return createSpeechEngine(createGoogleClient(options));
}

export function createClaudeEngine(options?: Parameters<typeof createClaudeClient>[0]) {
  return createSpeechEngine(createClaudeClient(options));
}

/** The engine of each company: a text goes to the one whose voice was picked, and to no other. */
export type NarrationEngines = Readonly<Record<VoiceProvider, NarrationEngine>>;

export function createNarrationEngines() {
  return {
    [VoiceProvider.MICROSOFT]: createEdgeEngine(),
    [VoiceProvider.GOOGLE]: createGoogleEngine(),
    [VoiceProvider.CLAUDE]: createClaudeEngine()
  } satisfies NarrationEngines;
}
