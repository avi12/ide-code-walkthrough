import { translate } from "@/shared/src/i18n/index.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import type { RatePercent, SpokenWord, SynthesisOutcome, Voice } from "@/shared/src/narration/index.ts";
import { SynthesisKind } from "@/shared/src/narration/speech/types.ts";
import { PROVIDER_NAMES } from "@/shared/src/narration/speech/voice-provider.ts";
import type { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { RETRY_POLICIES, withRetry } from "@/shared/src/net/retry.ts";

/** What one synthesis request came back with. */
export type ChunkOutcome =
  | {
      readonly kind: typeof SynthesisKind.SPOKEN;
      readonly audio: Uint8Array;
      readonly words: readonly SpokenWord[];
    }
  | Exclude<SynthesisOutcome, { kind: typeof SynthesisKind.SPOKEN }>;

export interface ChunkAttempt {
  readonly outcome: ChunkOutcome;
  /** The connection was refused, dropped or went quiet, so asking again can succeed. Speech costs nothing. */
  readonly isDropped: boolean;
}

/** No speech, and why. */
export function failedOutcome(reason: string) {
  return {
    kind: SynthesisKind.FAILED,
    reason
  } satisfies ChunkOutcome;
}

/** No speech, because the listener's sign-in is no longer good; `reason` says so. */
export function expiredOutcome(reason: string) {
  return {
    kind: SynthesisKind.SIGN_IN_EXPIRED,
    reason
  } satisfies ChunkOutcome;
}

/** An attempt that brought no speech. */
export function failedAttempt({ reason, isDropped = false }: { reason: string; isDropped?: boolean }) {
  return {
    outcome: failedOutcome(reason),
    isDropped
  } satisfies ChunkAttempt;
}

/** What `failedAttempt` answers. */
export type FailedAttempt = ReturnType<typeof failedAttempt>;

/** What a company whose voices need a sign-in answers somebody without one. */
export function signedOutOutcome(provider: VoiceProvider) {
  return failedOutcome(translate("voices_signed_out", PROVIDER_NAMES[provider]));
}

/** One piece of a text to speak. */
export interface ChunkRequest {
  readonly text: string;
  readonly voice: VoiceName;
  readonly rate: RatePercent;
}

/** The voices a company offers. */
export interface VoiceList {
  readonly voices: readonly Voice[];
  /** Whether they were listed for the listener's account there. */
  readonly isSignedIn: boolean;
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
  /** Undefined where nobody is signed in to a company that needs it. */
  voiceList(): Promise<VoiceList | undefined>;
  synthesize(request: ChunkRequest): Promise<ChunkOutcome>;
}

/** Speaks one chunk, asking again while the service turns the connection down or it drops. */
export function speakWithRetry<Attempt extends ChunkAttempt>(attempt: () => Promise<Attempt>) {
  return withRetry({
    attempt,
    judge: result => (result.isDropped ? {} : undefined),
    policy: RETRY_POLICIES.speech
  });
}
