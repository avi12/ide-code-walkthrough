import type { Brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";

/** A Gemini API key. Its text forms never show the key, so it cannot leak into a log or a message. */
export class GeminiApiKey {
  readonly #value: string;

  constructor(value: string) {
    if (value.trim() === "") {
      throw new RangeError("A Gemini API key cannot be blank");
    }

    this.#value = value;
  }

  /** The key itself; call it only where it goes on the wire. */
  reveal() {
    return this.#value;
  }

  toString() {
    return "GeminiApiKey(hidden)";
  }

  toJSON() {
    return this.toString();
  }
}

/** A Live API model name without the `models/` prefix, such as `gemini-3.8-live`. */
export type LiveModel = Brand<string, "LiveModel">;
/** One of Gemini Live's prebuilt voices, such as `Kore` or `Puck`. */
export type LiveVoice = Brand<string, "LiveVoice">;
/** The id Gemini gives a function call; its response must carry the same one. */
export type ToolCallId = Brand<string, "ToolCallId">;
/** What the server hands out to resume the same conversation on a new connection. */
export type ResumeHandle = Brand<string, "ResumeHandle">;

function nonBlank(value: string) {
  return value.trim() === "" ? undefined : value.trim();
}

export function liveModel(value: string) {
  return nonBlank(value) as LiveModel | undefined;
}
export function liveVoice(value: string) {
  return nonBlank(value) as LiveVoice | undefined;
}
export function toolCallId(value: string) {
  return value as ToolCallId;
}
export function resumeHandle(value: string) {
  return value as ResumeHandle;
}

export const DEFAULT_LIVE_MODEL = "gemini-3.8-live" as LiveModel;
export const DEFAULT_LIVE_VOICE = "Kore" as LiveVoice;

export interface LiveLanguage {
  readonly id: "en" | "he";
  readonly displayName: string;
  readonly rule: string;
  /** Reads the subscription engine's spoken nudges, in a voice that is not Gemini's. */
  readonly nudgeVoice: VoiceName;
}

export const LIVE_LANGUAGES = [
  {
    id: "en",
    displayName: "English",
    rule: "Speak English.",
    nudgeVoice: "en-US-AndrewNeural" as VoiceName
  },
  {
    id: "he",
    displayName: "Hebrew (עברית)",
    rule:
      "Speak natural spoken Hebrew. Keep code, identifiers and technical terms in English. " +
      "If the user switches to English, follow them.",
    nudgeVoice: "he-IL-AvriNeural" as VoiceName
  }
] as const satisfies readonly LiveLanguage[];

export type LiveLanguageId = (typeof LIVE_LANGUAGES)[number]["id"];

export const ENGLISH: LiveLanguage = LIVE_LANGUAGES[0];

export function liveLanguageById(id: string | undefined) {
  return (LIVE_LANGUAGES.find(language => language.id === id) ?? ENGLISH) satisfies LiveLanguage;
}

/** The fixed facts of the Live API. */
export const LIVE_DEFAULTS = {
  ENDPOINT:
    "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent",
  MIC_SAMPLE_RATE: 16_000,
  SPEAKER_SAMPLE_RATE: 24_000,
  MIC_MIME_TYPE: "audio/pcm;rate=16000"
} as const;

/** The key rides the query string, as the Live API documents for WebSockets. Never log this address. */
export function socketUrl(key: GeminiApiKey) {
  return `${LIVE_DEFAULTS.ENDPOINT}?key=${encodeURIComponent(key.reveal())}`;
}
