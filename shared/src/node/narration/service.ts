import { HttpMethod, HttpOutcomeKind, send } from "@/shared/src/agent/api/transports/http.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import { assembleClip, parseVoiceList, RATE_NORMAL, splitIntoChunks, voiceFor } from "@/shared/src/narration/index.ts";
import type {
  NarrationRequest,
  SpokenChunk,
  SynthesisOutcome,
  Voice,
  VoiceListResult
} from "@/shared/src/narration/index.ts";
import { SynthesisKind, VoiceListKind } from "@/shared/src/narration/speech/types.ts";
import { RETRY_POLICIES } from "@/shared/src/net/retry.ts";

import { EDGE_USER_AGENT, TRUSTED_CLIENT_TOKEN, VOICES_URL } from "./constants.ts";
import { openEdgeSocket, synthesizeChunk } from "./socket.ts";
import type { OpenSocket } from "./socket.ts";
import { ChunkOutcomeKind } from "./socket.ts";
import { createVoiceDiscovery, ProbeVerdict } from "./voice-discovery.ts";
import type { VoiceDiscovery } from "./voice-discovery.ts";

const MAX_CACHED_CLIPS = 64;
const HTTP_OK = 200;
const VOICE_LIST_TIMEOUT_MS = 10_000;
/** What a voice is tried with: one word is enough to hear whether it speaks. */
const PROBE_TEXT = "Hello.";

export type FetchText = (request: { url: string; userAgent: string }) => Promise<{
  status: number;
  body: string;
}>;

async function fetchText({ url, userAgent }: Parameters<FetchText>[0]) {
  const outcome = await send({
    url,
    method: HttpMethod.GET,
    headers: {
      "User-Agent": userAgent
    },
    timeoutMs: VOICE_LIST_TIMEOUT_MS,
    retry: RETRY_POLICIES.request
  });
  if (outcome.kind !== HttpOutcomeKind.RESPONSE) {
    throw new Error(translate("error_unreachable", new URL(url).host));
  }

  return outcome;
}

export interface NarrationEngine {
  speak({ request, signal }: { request: NarrationRequest; signal?: AbortSignal }): Promise<SynthesisOutcome>;
  voiceList(): Promise<VoiceListResult>;
  /** Settles once the background search for unlisted voices is done; at once where there is none. */
  discovered?(): Promise<void>;
}

/**
 * The Microsoft Edge Read Aloud client, anonymous (Edge's trusted client key and Sec-MS-GEC). The Kotlin plugin's
 * MSAL sign-in fallback is not ported: it needs Windows, a PowerShell helper and `msalruntime.dll`, and no Read
 * Aloud scope is known to accept an account token.
 */
export function createEdgeEngine({
  openSocket = openEdgeSocket,
  fetchVoiceText = fetchText,
  now = () => new Date(),
  discoveryFile
}: {
  openSocket?: OpenSocket;
  fetchVoiceText?: FetchText;
  now?: () => Date;
  /** Where the voices found beyond Read Aloud's list are kept; none, and only the list is offered. */
  discoveryFile?: string;
} = {}) {
  let cachedVoices: VoiceListResult | undefined;
  let discoveryPass: Promise<void> | undefined;

  async function probe(voice: VoiceName) {
    const outcome = await synthesizeChunk({
      text: PROBE_TEXT,
      voice,
      rate: RATE_NORMAL,
      openSocket,
      now
    });
    if (outcome.kind === ChunkOutcomeKind.REFUSED) {
      return ProbeVerdict.REFUSED;
    }

    const hasAudio = outcome.kind === ChunkOutcomeKind.SPOKEN && outcome.audio.byteLength > 0;
    return hasAudio ? ProbeVerdict.SPEAKS : ProbeVerdict.UNKNOWN;
  }

  const discovery: VoiceDiscovery | undefined =
    discoveryFile === undefined
      ? undefined
      : createVoiceDiscovery({
          file: discoveryFile,
          fetchPage: url =>
            fetchVoiceText({
              url,
              userAgent: EDGE_USER_AGENT
            }),
          probe
        });

  async function fetchVoiceList() {
    const query = new URLSearchParams({ trustedclienttoken: TRUSTED_CLIENT_TOKEN });
    let response: {
      status: number;
      body: string;
    };
    try {
      response = await fetchVoiceText({
        url: `${VOICES_URL}?${query}`,
        userAgent: EDGE_USER_AGENT
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return {
        kind: VoiceListKind.FAILED,
        reason: `Couldn't get the voice list: ${reason}`
      } satisfies VoiceListResult;
    }

    if (response.status !== HTTP_OK) {
      return {
        kind: VoiceListKind.FAILED,
        reason: `Couldn't get the voice list (${response.status})`
      } satisfies VoiceListResult;
    }

    const parsed = parseVoiceList(response.body);
    return (
      parsed.ok
        ? {
            kind: VoiceListKind.VOICES,
            voices: parsed.value
          }
        : {
            kind: VoiceListKind.FAILED,
            reason: parsed.error
          }
    ) satisfies VoiceListResult;
  }

  /** Kept once fetched, fetched again after a failure. */
  async function listedVoices() {
    if (cachedVoices?.kind === VoiceListKind.VOICES) {
      return cachedVoices;
    }

    cachedVoices = await fetchVoiceList();
    return cachedVoices;
  }

  /** The listed voices and those found to speak beyond them; a pass looking for more starts in the background. */
  async function voiceList() {
    const listed = await listedVoices();
    const isListOnly = discovery === undefined || listed.kind !== VoiceListKind.VOICES;
    if (isListOnly) {
      return listed;
    }

    discoveryPass ??= discovery.refresh(listed.voices).finally(() => {
      discoveryPass = undefined;
    });
    return {
      kind: VoiceListKind.VOICES,
      voices: [...listed.voices, ...(await discovery.extra(listed.voices))]
    } satisfies VoiceListResult;
  }

  /** Waits for the background pass, so a caller (a test, a script) sees what it found. */
  async function discovered() {
    await discoveryPass;
  }

  async function voicesOrUndefined() {
    const result = await voiceList();
    return (result.kind === VoiceListKind.VOICES ? result.voices : undefined) satisfies readonly Voice[] | undefined;
  }

  async function speak({ request, signal }: { request: NarrationRequest; signal?: AbortSignal }) {
    const chunks = splitIntoChunks({ text: request.text });
    if (chunks.length === 0) {
      return {
        kind: SynthesisKind.FAILED,
        reason: "There is no text to read aloud"
      } satisfies SynthesisOutcome;
    }

    const voice = await voiceFor({
      text: request.text,
      requested: request.voice,
      voices: voicesOrUndefined
    });
    const spoken: SpokenChunk[] = [];
    for (const chunk of chunks) {
      const outcome = await synthesizeChunk({
        text: chunk.text,
        voice,
        rate: request.rate,
        openSocket,
        now,
        ...(signal === undefined ? {} : { signal })
      });
      if (outcome.kind !== ChunkOutcomeKind.SPOKEN) {
        return {
          kind: SynthesisKind.FAILED,
          reason: outcome.reason
        } satisfies SynthesisOutcome;
      }

      spoken.push({
        chunk,
        audio: outcome.audio,
        words: outcome.words
      });
    }
    const clip = assembleClip({
      text: request.text,
      chunks: spoken
    });
    if (clip.audio.byteLength === 0) {
      return {
        kind: SynthesisKind.FAILED,
        reason: `The Read Aloud service sent no audio for voice ${voice}`
      } satisfies SynthesisOutcome;
    }

    return {
      kind: SynthesisKind.SPOKEN,
      clip,
      voice
    } satisfies SynthesisOutcome;
  }

  return {
    speak,
    voiceList,
    discovered
  } satisfies NarrationEngine;
}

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
  voices(): Promise<readonly Voice[]>;
}

function cacheKey(request: NarrationRequest) {
  return JSON.stringify([request.text, request.voice, request.rate]);
}

/** Narrates text through `engine`, remembering the most recent successful clips. */
export function createNarrationService(engine: NarrationEngine = createEdgeEngine()) {
  const clips = new Map<string, Promise<NarrationOutcome>>();

  async function synthesize(request: NarrationRequest) {
    try {
      const outcome = await engine.speak({ request });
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
    const result = await engine.voiceList();
    return (result.kind === VoiceListKind.VOICES ? result.voices : []) satisfies readonly Voice[];
  }

  return {
    narrate,
    voices
  } satisfies NarrationService;
}
