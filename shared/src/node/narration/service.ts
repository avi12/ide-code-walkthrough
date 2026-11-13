import { assembleClip, parseVoiceList, splitIntoChunks, voiceFor } from "@/shared/src/narration/index.ts";
import type {
  NarrationRequest,
  SpokenChunk,
  SynthesisOutcome,
  Voice,
  VoiceListResult
} from "@/shared/src/narration/index.ts";

import { EDGE_USER_AGENT, TRUSTED_CLIENT_TOKEN, VOICES_URL } from "./constants.ts";
import { openEdgeSocket, synthesizeChunk } from "./socket.ts";
import type { OpenSocket } from "./socket.ts";

const MAX_CACHED_CLIPS = 64;
const HTTP_OK = 200;

export type FetchText = (request: { url: string; userAgent: string }) => Promise<{
  status: number;
  body: string;
}>;

async function fetchText({ url, userAgent }: Parameters<FetchText>[0]) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": userAgent
    }
  });
  return {
    status: response.status,
    body: await response.text()
  };
}

export interface NarrationEngine {
  speak({ request, signal }: { request: NarrationRequest; signal?: AbortSignal }): Promise<SynthesisOutcome>;
  voiceList(): Promise<VoiceListResult>;
}

/**
 * The Microsoft Edge Read Aloud client, anonymous (Edge's trusted client key and Sec-MS-GEC). The Kotlin plugin's
 * MSAL sign-in fallback is not ported: it needs Windows, a PowerShell helper and `msalruntime.dll`, and no Read
 * Aloud scope is known to accept an account token.
 */
export function createEdgeEngine({
  openSocket = openEdgeSocket,
  fetchVoiceText = fetchText,
  now = () => new Date()
}: {
  openSocket?: OpenSocket;
  fetchVoiceText?: FetchText;
  now?: () => Date;
} = {}) {
  let cachedVoices: VoiceListResult | undefined;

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
        kind: "failed",
        reason: `Couldn't get the voice list: ${reason}`
      } satisfies VoiceListResult;
    }

    if (response.status !== HTTP_OK) {
      return {
        kind: "failed",
        reason: `Couldn't get the voice list (${response.status})`
      } satisfies VoiceListResult;
    }

    const parsed = parseVoiceList(response.body);
    return (
      parsed.ok
        ? {
            kind: "voices",
            voices: parsed.value
          }
        : {
            kind: "failed",
            reason: parsed.error
          }
    ) satisfies VoiceListResult;
  }

  /** Kept once fetched, fetched again after a failure. */
  async function voiceList() {
    if (cachedVoices?.kind === "voices") {
      return cachedVoices;
    }

    cachedVoices = await fetchVoiceList();
    return cachedVoices;
  }

  async function voicesOrUndefined() {
    const result = await voiceList();
    return (result.kind === "voices" ? result.voices : undefined) satisfies readonly Voice[] | undefined;
  }

  async function speak({ request, signal }: { request: NarrationRequest; signal?: AbortSignal }) {
    const chunks = splitIntoChunks({ text: request.text });
    if (chunks.length === 0) {
      return {
        kind: "failed",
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
      if (outcome.kind === "failed") {
        return outcome;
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
        kind: "failed",
        reason: `The Read Aloud service sent no audio for voice ${voice}`
      } satisfies SynthesisOutcome;
    }

    return {
      kind: "spoken",
      clip,
      voice
    } satisfies SynthesisOutcome;
  }

  return {
    speak,
    voiceList
  } satisfies NarrationEngine;
}

export type NarrationOutcome =
  | {
      readonly kind: "ready";
      readonly outcome: Extract<SynthesisOutcome, { kind: "spoken" }>;
    }
  | {
      readonly kind: "failed";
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
        outcome.kind === "spoken"
          ? {
              kind: "ready",
              outcome
            }
          : {
              kind: "failed",
              message: outcome.reason
            }
      ) satisfies NarrationOutcome;
    } catch (error) {
      return {
        kind: "failed",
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
      if (outcome.kind === "failed") {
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
    return (result.kind === "voices" ? result.voices : []) satisfies readonly Voice[];
  }

  return {
    narrate,
    voices
  } satisfies NarrationService;
}
