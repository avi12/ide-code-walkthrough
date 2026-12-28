import { translate } from "@/shared/src/i18n/index.ts";
import { sanitizeText } from "@/shared/src/narration/index.ts";
import type { VoiceListResult } from "@/shared/src/narration/index.ts";
import { VoiceListKind } from "@/shared/src/narration/speech/types.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { isRetryableStatus } from "@/shared/src/net/network-failure.ts";
import {
  ChunkOutcomeKind,
  failedAttempt,
  refusedOutcome,
  signedOutReason,
  speakWithRetry
} from "@/shared/src/node/narration/voice-client.ts";
import type { ChunkAttempt, ChunkRequest, VoiceClient } from "@/shared/src/node/narration/voice-client.ts";
// Google's side of the narration: the speech service behind Gemini's Listen button. It is private and can change at
// any time. Ported from avi/reverse-engineer-edge-tts/src/lib/google-tts (see research/gemini.md there)
import { errorText } from "@/shared/src/text.ts";

import { createApiKeySource } from "./api-key.ts";
import type { FetchPage, GoogleApiKey } from "./api-key.ts";
import { ChannelRefusal, exchangeMessages, openGoogleChannel } from "./channel.ts";
import type { OpenChannel } from "./channel.ts";
import { parseSpeechResponse, ResponseStatus, speechRequest } from "./messages.ts";
import type { GoogleServerId } from "./voice-list.ts";
import { googleVoiceStore } from "./voice-store.ts";
import type { GoogleVoiceStore } from "./voice-store.ts";
import { createWordReader } from "./word-reader.ts";

/** The server stops 45 seconds into a request, whatever is left of the text; the slowest language gets through this. */
const MAX_REQUEST_LENGTH = 500;
const MP3_BITS_PER_SECOND = 64_000;
/** Ours, not the service's: with requests this short, a long answer would otherwise be waited for piece by piece. */
const PARALLEL_REQUESTS = 4;

/**
 * What the service stumbles over: it marks a quote in place of its word and leaves other words unmarked, and counts every
 * place behind a backtick one too far. A quote between two letters is part of the word, as in a Hebrew acronym.
 */
const UNSPOKEN_MARKS = /`|(?<!\p{L})["«»]|["«»](?!\p{L})/gu;

/** With a key it does not take, the server keeps the channel open and says nothing; a good one answers in a second. */
export const SILENCE_TIMEOUT_MILLISECONDS = 10_000;

interface GoogleAttempt extends ChunkAttempt {
  /** The server took the request and never said a thing, as it does with a key it does not know. */
  readonly isUnanswered?: boolean;
}

const SILENCE = Symbol("silence");

/** A signal that aborts when nothing is heard for a while, and when the connection is done with. */
function createSilenceWatch() {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  function heard() {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(SILENCE), SILENCE_TIMEOUT_MILLISECONDS);
  }
  heard();
  return {
    signal: controller.signal,
    heard,
    isSilent: () => controller.signal.reason === SILENCE,
    /** Ends the connection, which the server would leave open. */
    end() {
      clearTimeout(timer);
      controller.abort();
    }
  };
}

interface SpeechRequest {
  readonly text: string;
  readonly voice: GoogleServerId;
  readonly signal?: AbortSignal | undefined;
}

/** One connection per request; it resolves with what came of it and never throws. */
async function attemptChunk({
  text,
  voice,
  signal,
  apiKey,
  openChannel
}: SpeechRequest & {
  apiKey: GoogleApiKey;
  openChannel: OpenChannel;
}) {
  // The text as Microsoft gets it: the same length, so a place in it is one in the text
  const spokenText = sanitizeText(text).replace(UNSPOKEN_MARKS, " ");
  const reader = createWordReader(spokenText);
  const audioParts: Uint8Array[] = [];
  const watch = createSilenceWatch();
  let isAnswered = false;
  try {
    const responses = exchangeMessages({
      apiKey,
      messages: speechRequest({
        text: spokenText,
        voice
      }),
      signal: signal === undefined ? watch.signal : AbortSignal.any([signal, watch.signal]),
      openChannel
    });
    for await (const bytes of responses) {
      isAnswered = true;
      watch.heard();
      const { status, audio, isEndOfData, mark } = parseSpeechResponse(bytes);
      if (status === ResponseStatus.ERROR) {
        return failedAttempt({ reason: translate("narration_google_unreadable") });
      }

      if (audio !== undefined) {
        audioParts.push(audio);
      }

      if (mark !== undefined) {
        reader.read(mark);
      }

      const isFinished = isEndOfData || status === ResponseStatus.DONE;
      if (isFinished) {
        return {
          outcome: {
            kind: ChunkOutcomeKind.SPOKEN,
            audio: new Uint8Array(Buffer.concat(audioParts)),
            words: reader.words()
          },
          isDropped: false
        } satisfies GoogleAttempt;
      }
    }
    return failedAttempt({
      reason: translate("narration_google_dropped"),
      isDropped: true
    });
  } catch (error) {
    if (signal?.aborted === true) {
      return failedAttempt({ reason: translate("narration_google_dropped") });
    }

    if (watch.isSilent()) {
      return {
        ...failedAttempt({
          reason: translate("narration_google_silent"),
          isDropped: isAnswered
        }),
        isUnanswered: !isAnswered
      } satisfies GoogleAttempt;
    }

    if (error instanceof ChannelRefusal) {
      return failedAttempt({
        reason: translate("narration_google_refused", error.status),
        isDropped: isRetryableStatus({
          status: error.status,
          isIdempotent: true
        })
      });
    }

    return failedAttempt({
      reason: translate("narration_google_failed", errorText(error)),
      // `fetch` says a connection that failed with a TypeError; anything else is an answer that cannot be read
      isDropped: error instanceof TypeError
    });
  } finally {
    watch.end();
  }
}

/** Google's voices, anonymous. A text comes here only when the listener picked one of them. */
export function createGoogleClient({
  voices = googleVoiceStore,
  openChannel = openGoogleChannel,
  fetchPage
}: {
  voices?: Pick<GoogleVoiceStore, "load">;
  openChannel?: OpenChannel;
  fetchPage?: FetchPage;
} = {}) {
  const keys = createApiKeySource(fetchPage);

  function speakWith({ apiKey, ...request }: SpeechRequest & { apiKey: GoogleApiKey }) {
    return speakWithRetry<GoogleAttempt>({
      attempt: () =>
        attemptChunk({
          ...request,
          apiKey,
          openChannel
        }),
      signal: request.signal
    });
  }

  async function synthesize({ text, voice, signal }: Omit<ChunkRequest, "rate">) {
    const listed = await voices.load();
    if (listed === undefined) {
      return failedAttempt({ reason: signedOutReason(VoiceProvider.GOOGLE) }).outcome;
    }

    const known = listed.find(({ shortName }) => shortName === voice);
    if (known === undefined) {
      return refusedOutcome(translate("narration_google_unknown_voice", voice));
    }

    const apiKey = await keys.read();
    if (apiKey === undefined) {
      return failedAttempt({ reason: translate("narration_google_no_key") }).outcome;
    }

    const request = {
      text,
      voice: known.serverId,
      signal
    };
    const attempt = await speakWith({
      ...request,
      apiKey
    });
    if (!attempt.isUnanswered) {
      return attempt.outcome;
    }

    const changedKey = await keys.readAnother(apiKey);
    if (changedKey === undefined) {
      return attempt.outcome;
    }

    const second = await speakWith({
      ...request,
      apiKey: changedKey
    });
    return second.outcome;
  }

  return {
    maxChunkLength: MAX_REQUEST_LENGTH,
    parallelRequests: PARALLEL_REQUESTS,
    bitsPerSecond: MP3_BITS_PER_SECOND,
    // No speed setting of the service was found
    isRateInAudio: false,
    async voiceList() {
      const listed = await voices.load();
      return (
        listed === undefined
          ? {
              kind: VoiceListKind.FAILED,
              reason: signedOutReason(VoiceProvider.GOOGLE)
            }
          : {
              kind: VoiceListKind.VOICES,
              voices: listed
            }
      ) satisfies VoiceListResult;
    },
    synthesize
  } satisfies VoiceClient;
}
