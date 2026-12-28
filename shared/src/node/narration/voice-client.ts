import { translate } from "@/shared/src/i18n/index.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import type { RatePercent, SpokenWord, VoiceListResult } from "@/shared/src/narration/index.ts";
import { PROVIDER_NAMES } from "@/shared/src/narration/speech/voice-provider.ts";
import type { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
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

/** An attempt that brought no speech. */
export function failedAttempt({ reason, isDropped = false }: { reason: string; isDropped?: boolean }) {
  return {
    outcome: {
      kind: ChunkOutcomeKind.FAILED,
      reason
    },
    isDropped
  } satisfies ChunkAttempt;
}

/** Why a company whose voices need a sign-in has none to speak with. */
export function signedOutReason(provider: VoiceProvider) {
  return translate("voices_signed_out", PROVIDER_NAMES[provider]);
}

export function refusedOutcome(reason: string) {
  return {
    kind: ChunkOutcomeKind.REFUSED,
    reason
  } satisfies ChunkOutcome;
}

/** One piece of a text to speak. */
export interface ChunkRequest {
  readonly text: string;
  readonly voice: VoiceName;
  readonly rate: RatePercent;
  readonly signal?: AbortSignal;
}

/** One company's speech service: what differs between them, and nothing else. */
export interface VoiceClient {
  /** The most text one request may carry. */
  readonly maxChunkLength: number;
  /** How many pieces of one text are asked for at once. */
  readonly parallelRequests: number;
  /** The constant bit rate of the mp3 it sends; undefined for a service whose audio is WAV, which says its own. */
  readonly bitsPerSecond: number | undefined;
  /** Whether the audio comes at the asked speed; when it does not, the finished clip is brought to it. */
  readonly isRateInAudio: boolean;
  voiceList(): Promise<VoiceListResult>;
  synthesize(request: ChunkRequest): Promise<ChunkOutcome>;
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
