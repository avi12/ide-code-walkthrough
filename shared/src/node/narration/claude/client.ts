import { z } from "zod";

import { parseJson } from "@/shared/src/agent/tools/json.ts";
import { decodeOpusPackets } from "@/shared/src/audio/decode-opus.ts";
import { encodeWav, frameCount } from "@/shared/src/audio/index.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import {
  CLAUDE_VOICES,
  claudeServerId,
  claudeVoiceSchema,
  sanitizeText,
  TICKS_PER_SECOND
} from "@/shared/src/narration/index.ts";
import type { SpokenWord, VoiceListResult } from "@/shared/src/narration/index.ts";
import { VoiceListKind } from "@/shared/src/narration/speech/types.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { converse, NORMAL_CLOSE_CODE } from "@/shared/src/node/narration/speech-socket.ts";
import type { OpenSocket } from "@/shared/src/node/narration/speech-socket.ts";
import {
  ChunkOutcomeKind,
  failedAttempt,
  refusedOutcome,
  signedOutReason,
  speakWithRetry
} from "@/shared/src/node/narration/voice-client.ts";
import type { ChunkAttempt, ChunkRequest, VoiceClient } from "@/shared/src/node/narration/voice-client.ts";
// Claude's side of the narration: the speech service behind claude.ai's Read aloud. It is private and can change at any
// time; it answers only a signed-in account. Ported from avi/reverse-engineer-edge-tts/src/lib/claude-tts
import { errorText } from "@/shared/src/text.ts";

import {
  CLAUDE_ORIGIN,
  FIRST_ANSWER_TIMEOUT_MS,
  FIXED_SPEECH_PARAMETERS,
  MAX_REQUEST_LENGTH,
  NORMAL_SPEED,
  SPEECH_SOCKET_URL,
  SpeechParameter
} from "./constants.ts";
import { claudeSessionStore } from "./session-store.ts";
import type { SessionStore } from "./session-store.ts";
import { findChatOrganization, sessionHeaders } from "./session.ts";
import type { BrowserSession } from "./session.ts";

const MAX_SERVER_MESSAGE_LENGTH = 200;
/** The close code with no frame before it that answers a request the service will not take. */
const REFUSED_REQUEST_CLOSE_CODE = 1003;

const serverMessageSchema = z.object({ type: z.string() }).loose();

/** Claude sends no word timings: the words are spread over the audio by their letters, enough to time a cue. */
export function spreadWords({ text, durationTicks }: { text: string; durationTicks: number }) {
  const matches = [...text.matchAll(/\S+/g)];
  const letters = matches.reduce((total, match) => total + match[0].length, 0);
  if (letters === 0) {
    return [] satisfies SpokenWord[];
  }

  let passed = 0;
  return matches.map(match => {
    const word = {
      offsetTicks: Math.floor((passed / letters) * durationTicks),
      durationTicks: Math.floor((match[0].length / letters) * durationTicks),
      text: match[0],
      chunkOffset: match.index
    } satisfies SpokenWord;
    passed += match[0].length;
    return word;
  });
}

function speechUrl({ voice, organization }: { voice: string; organization: string }) {
  const parameters = new URLSearchParams({
    ...FIXED_SPEECH_PARAMETERS,
    [SpeechParameter.VOICE]: voice,
    [SpeechParameter.SPEED]: NORMAL_SPEED,
    [SpeechParameter.ORGANIZATION]: organization
  });
  return `${SPEECH_SOCKET_URL}?${parameters}`;
}

async function attemptChunk({
  text,
  voice,
  organization,
  session,
  openSocket,
  signal
}: {
  text: string;
  voice: string;
  organization: string;
  session: BrowserSession;
  openSocket: OpenSocket | undefined;
  signal: AbortSignal | undefined;
}) {
  const spokenText = sanitizeText(text);
  const packets: Uint8Array[] = [];
  const failure = await converse({
    url: speechUrl({
      voice,
      organization
    }),
    // As the page's own handshake would be
    headers: {
      Origin: CLAUDE_ORIGIN,
      ...sessionHeaders(session)
    },
    openSocket,
    signal,
    silenceMs: FIRST_ANSWER_TIMEOUT_MS,
    isSilenceWatchedThroughout: false,
    silent: failedAttempt({ reason: translate("narration_claude_silent") }),
    unreachable: translate("narration_claude_unreachable"),
    cancelled: translate("narration_claude_unreachable"),
    createConversation: end => ({
      requests: () => [
        JSON.stringify({
          type: "text_chunk",
          text: spokenText
        }),
        JSON.stringify({ type: "close_stream" })
      ],
      onBinary: bytes => packets.push(bytes),
      onText(message) {
        const isComplete = serverMessageSchema.safeParse(parseJson(message)).data?.type === "SpeechComplete";
        end(
          isComplete
            ? undefined
            : failedAttempt({
                reason: translate("narration_claude_said", message.slice(0, MAX_SERVER_MESSAGE_LENGTH))
              })
        );
      },
      onClose(code) {
        end(
          code === NORMAL_CLOSE_CODE
            ? undefined
            : failedAttempt({
                reason: translate("narration_claude_closed", code),
                isDropped: code !== REFUSED_REQUEST_CLOSE_CODE
              })
        );
      }
    })
  });
  if (failure !== undefined) {
    return failure;
  }

  try {
    const clip = await decodeOpusPackets(packets);
    return {
      outcome: {
        kind: ChunkOutcomeKind.SPOKEN,
        audio: encodeWav(clip),
        words: spreadWords({
          text: spokenText,
          durationTicks: Math.floor((frameCount(clip) / clip.sampleRate) * TICKS_PER_SECOND)
        })
      },
      isDropped: false
    } satisfies ChunkAttempt;
  } catch (error) {
    return failedAttempt({
      reason: translate("narration_claude_failed", errorText(error))
    });
  }
}

/** Claude's voices. A text comes here only when the listener picked one of them, and only a signed-in one is spoken. */
export function createClaudeClient({
  store = claudeSessionStore,
  openSocket,
  findOrganization = findChatOrganization
}: {
  store?: SessionStore;
  openSocket?: OpenSocket;
  /** The seam tests fake: the id of the plan that chats, undefined when the session is no sign-in. */
  findOrganization?: typeof findChatOrganization;
} = {}) {
  async function synthesize({ text, voice, signal }: Omit<ChunkRequest, "rate">) {
    const known = claudeVoiceSchema.safeParse(voice);
    if (!known.success) {
      return refusedOutcome(translate("narration_claude_unknown_voice", voice));
    }

    const session = await store.load();
    const organization = session === undefined ? undefined : await findOrganization(session);
    if (session === undefined || organization === undefined) {
      return failedAttempt({ reason: signedOutReason(VoiceProvider.CLAUDE) }).outcome;
    }

    const { outcome } = await speakWithRetry({
      attempt: () =>
        attemptChunk({
          text,
          voice: claudeServerId(known.data),
          organization,
          session,
          openSocket,
          signal
        }),
      signal
    });
    return outcome;
  }

  return {
    maxChunkLength: MAX_REQUEST_LENGTH,
    parallelRequests: 1,
    bitsPerSecond: undefined,
    // The service takes 0.7 to 1.5 only, so the finished clip is brought to the speed
    isRateInAudio: false,
    async voiceList() {
      // Signed out, the company is listed as unavailable, which is where the listener is offered to sign in
      return (
        (await store.load()) === undefined
          ? {
              kind: VoiceListKind.FAILED,
              reason: signedOutReason(VoiceProvider.CLAUDE)
            }
          : {
              kind: VoiceListKind.VOICES,
              voices: CLAUDE_VOICES
            }
      ) satisfies VoiceListResult;
    },
    synthesize
  } satisfies VoiceClient;
}
