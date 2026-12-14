// The wire of the `speech-to-text` binary (`shared/speech`): one JSON command per stdin line, one JSON event per
// stdout line. The Rust twin is `shared/speech/src/protocol.rs`; change both together.
import { z } from "zod";

/** A Whisper language code (`en`, `he`). */
export const speechLanguageSchema = z
  .string()
  .regex(/^[a-z]{2,3}$/u)
  .brand<"SpeechLanguage">();
export type SpeechLanguage = z.infer<typeof speechLanguageSchema>;

/** How loud the microphone is, from 0 (silence) to 1 (full scale). */
export const speechLevelSchema = z.number().min(0).max(1).brand<"SpeechLevel">();
export type SpeechLevel = z.infer<typeof speechLevelSchema>;

export const SpeechCommandType = {
  START: "start",
  STOP: "stop",
  CANCEL: "cancel"
} as const;

export const speechCommandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal(SpeechCommandType.START),
    /** One forces the language, several narrow the detection to them, none lets Whisper pick. */
    languages: z.exactOptional(z.array(speechLanguageSchema).readonly())
  }),
  z.object({ type: z.literal(SpeechCommandType.STOP) }),
  z.object({ type: z.literal(SpeechCommandType.CANCEL) })
]);
export type SpeechCommand = Readonly<z.infer<typeof speechCommandSchema>>;

/** Why voice typing failed, from the closed set the binary reports (plus the two the client adds). */
export const SpeechErrorKind = {
  NO_MICROPHONE: "noMicrophone",
  MICROPHONE_BLOCKED: "microphoneBlocked",
  MICROPHONE_FAILED: "microphoneFailed",
  DOWNLOAD_FAILED: "downloadFailed",
  MODEL_CORRUPT: "modelCorrupt",
  MODEL_FAILED: "modelFailed",
  BAD_COMMAND: "badCommand",
  /** The binary is missing, would not start, or exited. */
  ENGINE_UNAVAILABLE: "engineUnavailable"
} as const;
export type SpeechErrorKind = (typeof SpeechErrorKind)[keyof typeof SpeechErrorKind];

export const SpeechEventType = {
  MODEL_PROGRESS: "modelProgress",
  LISTENING: "listening",
  LEVEL: "level",
  TRANSCRIBING: "transcribing",
  TRANSCRIPT: "transcript",
  ERROR: "error"
} as const;

const byteCountSchema = z.number().int().nonnegative();

export const speechEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal(SpeechEventType.MODEL_PROGRESS),
    receivedBytes: byteCountSchema,
    totalBytes: byteCountSchema
  }),
  z.object({ type: z.literal(SpeechEventType.LISTENING) }),
  z.object({
    type: z.literal(SpeechEventType.LEVEL),
    value: speechLevelSchema
  }),
  z.object({ type: z.literal(SpeechEventType.TRANSCRIBING) }),
  z.object({
    type: z.literal(SpeechEventType.TRANSCRIPT),
    /** Empty when nothing was said. */
    text: z.string(),
    language: speechLanguageSchema.nullable()
  }),
  z.object({
    type: z.literal(SpeechEventType.ERROR),
    kind: z.enum(SpeechErrorKind),
    message: z.string()
  })
]);
export type SpeechEvent = Readonly<z.infer<typeof speechEventSchema>>;

/** One stdout line as an event; `undefined` for a line that is not one (logged by the caller). */
export function parseSpeechEvent(line: string) {
  try {
    const parsed = speechEventSchema.safeParse(JSON.parse(line));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
