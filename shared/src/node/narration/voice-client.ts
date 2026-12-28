import type { VoiceName } from "@/shared/src/model.ts";
import type { AudioFormat, RatePercent, SpokenWord, VoiceListResult } from "@/shared/src/narration/index.ts";
import { RETRY_POLICIES, withRetry } from "@/shared/src/net/retry.ts";

export const ChunkOutcomeKind = {
  SPOKEN: "spoken",
  FAILED: "failed",
  /** The service will not speak in this voice, and asking again changes nothing. */
  REFUSED: "refused"
} as const;

/** What one synthesis request came back with. */
export type ChunkOutcome =
  | {
      readonly kind: typeof ChunkOutcomeKind.SPOKEN;
      readonly audio: Uint8Array;
      readonly words: readonly SpokenWord[];
    }
  | {
      readonly kind: typeof ChunkOutcomeKind.FAILED | typeof ChunkOutcomeKind.REFUSED;
      readonly reason: string;
    };

export interface ChunkAttempt {
  readonly outcome: ChunkOutcome;
  /** The connection was refused, dropped or went quiet, so asking again can succeed. Speech costs nothing. */
  readonly isDropped: boolean;
}

/** One company's speech service: what differs between them, and nothing else. */
export interface VoiceClient {
  /** The most text one request may carry. */
  readonly maxChunkLength: number;
  /** How many pieces of one text are asked for at once. */
  readonly parallelRequests: number;
  /** The constant bit rate of the mp3 it sends. */
  readonly bitsPerSecond: number;
  /** What its audio is: an mp3 unless said (WAV is joined by its samples, so `bitsPerSecond` is not read). */
  readonly audioFormat?: AudioFormat;
  /** Whether the audio comes at the asked speed; when it does not, the finished clip is brought to it. */
  readonly isRateInAudio: boolean;
  voiceList(): Promise<VoiceListResult>;
  synthesize(request: {
    text: string;
    voice: VoiceName;
    rate: RatePercent;
    signal?: AbortSignal;
  }): Promise<ChunkOutcome>;
}

/** Speaks one chunk, asking again while the service turns the connection down or it drops. */
export async function speakWithRetry<Attempt extends ChunkAttempt>({
  attempt,
  signal
}: {
  attempt: () => Promise<Attempt>;
  signal?: AbortSignal | undefined;
}) {
  return withRetry({
    attempt,
    judge: result => (result.isDropped ? {} : undefined),
    policy: RETRY_POLICIES.speech,
    signal
  });
}
