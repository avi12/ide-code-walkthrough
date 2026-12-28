// Claude's side of the narration: the speech service behind claude.ai's Read aloud. It is private and can change at any
// time; it answers only a signed-in account. Ported from avi/reverse-engineer-edge-tts/src/lib/claude-tts
import { z } from "zod";

import { decodeOpusPackets } from "@/shared/src/audio/decode-opus.ts";
import { encodeWav } from "@/shared/src/audio/index.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import {
  AudioFormat,
  CLAUDE_VOICES,
  claudeServerId,
  claudeVoiceSchema,
  sanitizeText
} from "@/shared/src/narration/index.ts";
import type { SpokenWord, VoiceListResult } from "@/shared/src/narration/index.ts";
import { VoiceListKind } from "@/shared/src/narration/speech/types.ts";
import { ChunkOutcomeKind, speakWithRetry } from "@/shared/src/node/narration/voice-client.ts";
import type { ChunkAttempt, ChunkOutcome, VoiceClient } from "@/shared/src/node/narration/voice-client.ts";
import { openNodeWebSocket } from "@/shared/src/node/web-socket.ts";

import {
  FIRST_ANSWER_TIMEOUT_MS,
  FIXED_SPEECH_PARAMETERS,
  MAX_REQUEST_LENGTH,
  NORMAL_CLOSE_CODE,
  NORMAL_SPEED,
  SPEECH_SOCKET_URL,
  SpeechParameter
} from "./constants.ts";
import { claudeSessionStore } from "./session-store.ts";
import type { SessionStore } from "./session-store.ts";
import { findChatOrganization, handshakeHeaders } from "./session.ts";
import type { ClaudeSession } from "./session.ts";

const TICKS_PER_SECOND = 10_000_000;
const PCM_BYTES_PER_SECOND = 48_000 * 2;
const MAX_SERVER_MESSAGE_LENGTH = 200;
/** The close code with no frame before it that answers a request the service will not take. */
const REFUSED_REQUEST_CLOSE_CODE = 1003;

function ignore() {}

function openDeferred() {
  let resolve: (result: ClaudeAttempt | undefined) => void = ignore;
  const promise = new Promise<ClaudeAttempt | undefined>(settle => {
    resolve = settle;
  });
  return {
    resolve,
    promise
  };
}

const serverMessageSchema = z.object({ type: z.string() }).loose();

/** What a socket is to this client; tests fake it. */
export interface ClaudeSocket {
  onOpen(listener: () => void): void;
  onText(listener: (text: string) => void): void;
  onBinary(listener: (bytes: Uint8Array) => void): void;
  onError(listener: () => void): void;
  onClose(listener: (code: number) => void): void;
  send(text: string): void;
  close(): void;
}
export type OpenClaudeSocket = (request: { url: string; session: ClaudeSession }) => ClaudeSocket;

export function openClaudeSocket({ url, session }: { url: string; session: ClaudeSession }) {
  const socket = openNodeWebSocket({
    url,
    headers: handshakeHeaders(session)
  });
  socket.binaryType = "arraybuffer";
  return {
    onOpen: listener => socket.addEventListener("open", listener),
    onText: listener =>
      socket.addEventListener("message", event => {
        if (typeof event.data === "string") {
          listener(event.data);
        }
      }),
    onBinary: listener =>
      socket.addEventListener("message", event => {
        if (event.data instanceof ArrayBuffer) {
          listener(new Uint8Array(event.data));
        }
      }),
    onError: listener => socket.addEventListener("error", listener),
    onClose: listener => socket.addEventListener("close", event => listener(event.code)),
    send: text => socket.send(text),
    close: () => socket.close()
  } satisfies ClaudeSocket;
}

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

interface ClaudeAttempt extends ChunkAttempt {
  readonly outcome: ChunkOutcome;
}

function failed({ reason, isDropped = false }: { reason: string; isDropped?: boolean }) {
  return {
    outcome: {
      kind: ChunkOutcomeKind.FAILED,
      reason
    },
    isDropped
  } satisfies ClaudeAttempt;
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
  session: ClaudeSession;
  openSocket: OpenClaudeSocket;
  signal: AbortSignal | undefined;
}) {
  const spokenText = sanitizeText(text);
  const packets: Uint8Array[] = [];
  const socket = openSocket({
    url: speechUrl({
      voice,
      organization
    }),
    session
  });
  const finished = openDeferred();
  const timer = setTimeout(
    () => finished.resolve(failed({ reason: translate("narration_claude_silent") })),
    FIRST_ANSWER_TIMEOUT_MS
  );
  socket.onOpen(() => {
    socket.send(
      JSON.stringify({
        type: "text_chunk",
        text: spokenText
      })
    );
    socket.send(JSON.stringify({ type: "close_stream" }));
  });
  socket.onBinary(bytes => {
    clearTimeout(timer);
    packets.push(bytes);
  });
  socket.onText(message => {
    clearTimeout(timer);
    const type = serverMessageSchema.safeParse(safeJson(message)).data?.type;
    if (type === "SpeechComplete") {
      finished.resolve(undefined);
      return;
    }

    finished.resolve(
      failed({ reason: translate("narration_claude_said", message.slice(0, MAX_SERVER_MESSAGE_LENGTH)) })
    );
  });
  socket.onError(() =>
    finished.resolve(
      failed({
        reason: translate("narration_claude_unreachable"),
        isDropped: true
      })
    )
  );
  socket.onClose(code => {
    finished.resolve(
      code === NORMAL_CLOSE_CODE
        ? undefined
        : failed({
            reason: translate("narration_claude_closed", code),
            isDropped: code !== REFUSED_REQUEST_CLOSE_CODE
          })
    );
  });
  signal?.addEventListener(
    "abort",
    () => finished.resolve(failed({ reason: translate("narration_claude_unreachable") })),
    {
      once: true
    }
  );
  try {
    const failure = await finished.promise;
    if (failure !== undefined) {
      return failure;
    }

    const clip = await decodeOpusPackets(packets);
    return {
      outcome: {
        kind: ChunkOutcomeKind.SPOKEN,
        audio: encodeWav(clip),
        words: spreadWords({
          text: spokenText,
          durationTicks: Math.floor((clip.pcm.length / PCM_BYTES_PER_SECOND) * TICKS_PER_SECOND)
        })
      },
      isDropped: false
    } satisfies ClaudeAttempt;
  } catch (error) {
    return failed({
      reason: translate("narration_claude_failed", error instanceof Error ? error.message : String(error))
    });
  } finally {
    clearTimeout(timer);
    socket.close();
  }
}

function safeJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Claude's voices. A text comes here only when the listener picked one of them, and only a signed-in one is spoken. */
export function createClaudeClient({
  store = claudeSessionStore,
  openSocket = openClaudeSocket,
  findOrganization = findChatOrganization
}: {
  store?: SessionStore;
  openSocket?: OpenClaudeSocket;
  /** The seam tests fake: the id of the plan that chats, undefined when the session is no sign-in. */
  findOrganization?: typeof findChatOrganization;
} = {}) {
  async function synthesize({ text, voice, signal }: { text: string; voice: VoiceName; signal?: AbortSignal }) {
    const known = claudeVoiceSchema.safeParse(voice);
    if (!known.success) {
      return {
        kind: ChunkOutcomeKind.REFUSED,
        reason: translate("narration_claude_unknown_voice", voice)
      } satisfies ChunkOutcome;
    }

    const session = await store.load();
    const organization = session === undefined ? undefined : await findOrganization(session);
    if (session === undefined || organization === undefined) {
      return failed({ reason: translate("narration_claude_signed_out") }).outcome satisfies ChunkOutcome;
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
    // Not used: the audio is WAV, whose length its own samples say
    bitsPerSecond: 0,
    audioFormat: AudioFormat.WAV,
    // The service takes 0.7 to 1.5 only, so the finished clip is brought to the speed
    isRateInAudio: false,
    async voiceList() {
      // Signed out, the company is listed as unavailable, which is where the listener is offered to sign in
      return (
        (await store.load()) === undefined
          ? {
              kind: VoiceListKind.FAILED,
              reason: translate("narration_claude_signed_out")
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
