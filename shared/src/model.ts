// The walkthrough data, mirroring the Kotlin `model/` package, as zod schemas the types are read from. A bare string or
// number never crosses a module boundary where one of these types says what it is.
import { z } from "zod";

import { omittable, undefinable } from "./guard.ts";

const MAX_LINE_NUMBER = 2_147_483_647;
const ABSOLUTE_PATH = /^([A-Za-z]:)?\//;
export const HASH_HEX_LENGTH = 64;
const CONTENT_HASH = new RegExp(`^[0-9a-f]{${HASH_HEX_LENGTH}}$`);
const CURRENT_FOLDER_PREFIX = "./";
/** Room for a project's own part with what qualifies it, as in "Portal placement (shared with ...)". */
export const AREA_NAME_LIMIT = 64;

/** Forward slashes, no leading `./`; undefined for an absolute path, a drive path or a `..` segment. */
export function normalizedProjectPath(raw: string) {
  const slashed = slashedPath(raw);
  const normalized = slashed.startsWith(CURRENT_FOLDER_PREFIX) ? slashed.slice(CURRENT_FOLDER_PREFIX.length) : slashed;
  const isEscaping = normalized.split("/").includes("..");
  const isInvalid = normalized === "" || ABSOLUTE_PATH.test(normalized) || isEscaping;
  return isInvalid ? undefined : normalized;
}

/** Forward slashes. */
export function slashedPath(raw: string) {
  return raw.trim().replaceAll("\\", "/");
}

const trimmedText = z.string().trim().min(1);

/** Relative to the project root, forward slashes. */
export const projectPathSchema = z
  .string()
  .refine(value => normalizedProjectPath(value) === value)
  .brand<"ProjectPath">();
export type ProjectPath = z.infer<typeof projectPathSchema>;

/** Never blank. */
export const modelIdSchema = trimmedText.brand<"ModelId">();
export type ModelId = z.infer<typeof modelIdSchema>;

/** An agent's own conversation id. */
export const sessionIdSchema = trimmedText.brand<"SessionId">();
export type SessionId = z.infer<typeof sessionIdSchema>;

/** One chat in the history. */
export const chatIdSchema = trimmedText.brand<"ChatId">();
export type ChatId = z.infer<typeof chatIdSchema>;

export const turnIdSchema = z.number().int().brand<"TurnId">();
export type TurnId = z.infer<typeof turnIdSchema>;

/** 1-based. */
export const lineNumberSchema = z.number().int().min(1).max(MAX_LINE_NUMBER).brand<"LineNumber">();
export type LineNumber = z.infer<typeof lineNumberSchema>;

/** `en-US-AriaNeural` */
export const voiceNameSchema = trimmedText.brand<"VoiceName">();
export type VoiceName = z.infer<typeof voiceNameSchema>;

/** `Speakers (Realtek(R) Audio)`: what sound is heard on, by the name the system gives it. */
export const outputDeviceSchema = trimmedText.brand<"OutputDevice">();
export type OutputDevice = z.infer<typeof outputDeviceSchema>;

/** "Frontend", "Content script"; at most {@link AREA_NAME_LIMIT} long, trimmed, never blank. */
export const areaNameSchema = z
  .string()
  .max(AREA_NAME_LIMIT)
  .refine(value => value !== "" && value.trim() === value)
  .brand<"AreaName">();
export type AreaName = z.infer<typeof areaNameSchema>;

/** Lowercase hex SHA-256, 64 chars. */
export const contentHashSchema = z.string().regex(CONTENT_HASH).brand<"ContentHash">();
export type ContentHash = z.infer<typeof contentHashSchema>;

/** Project-relative, forward slashes; else absolute, forward slashes. */
export const reliedPathSchema = z
  .string()
  .refine(value => value !== "" && slashedPath(value) === value)
  .brand<"ReliedPath">();
export type ReliedPath = z.infer<typeof reliedPathSchema>;

/** A file a step relies on, and what it held when the walkthrough was written. */
export const relianceSchema = z.object({
  path: reliedPathSchema,
  hash: contentHashSchema
});
export type Reliance = Readonly<z.infer<typeof relianceSchema>>;

/** A 1-based, inclusive line range with `start <= end`. */
export const lineRangeSchema = z
  .object({
    start: lineNumberSchema,
    end: lineNumberSchema
  })
  .refine(range => range.start <= range.end);
export type LineRange = Readonly<z.infer<typeof lineRangeSchema>>;

export const Role = {
  USER: "user",
  AGENT: "agent"
} as const;
export const roleSchema = z.enum(Role);
export type Role = z.infer<typeof roleSchema>;

export const stepMessageSchema = z.object({
  role: roleSchema,
  text: z.string()
});
export type StepMessage = Readonly<z.infer<typeof stepMessageSchema>>;

export const walkthroughStepSchema = z
  .object({
    file: projectPathSchema,
    lines: lineRangeSchema.readonly(),
    title: z.string(),
    explanation: z.string(),
    mermaid: undefinable(z.string()),
    narration: z.string(),
    area: undefinable(areaNameSchema),
    /** The lines lit up while each sentence of `narration` is spoken, in order; may be empty. */
    focus: z.array(lineRangeSchema.readonly()).readonly(),
    /** The step's file and the files it (transitively) references; absent in chats saved before this existed. */
    reliesOn: omittable(z.array(relianceSchema.readonly()).readonly()),
    /** The conversation held under this step; taken as it comes. */
    thread: z.exactOptional(z.custom<readonly StepMessage[]>())
  })
  .refine(({ lines, focus }) => focus.every(range => range.start >= lines.start && range.end <= lines.end));
export type WalkthroughStep = Readonly<z.infer<typeof walkthroughStepSchema>>;

export const walkthroughSchema = z.object({
  title: z.string(),
  summary: z.string(),
  steps: z.array(walkthroughStepSchema).readonly()
});
export type Walkthrough = Readonly<z.infer<typeof walkthroughSchema>>;

export const chatTurnSchema = z.object({
  id: turnIdSchema,
  role: roleSchema,
  text: z.string(),
  walkthrough: undefinable(walkthroughSchema)
});
export type ChatTurn = Readonly<z.infer<typeof chatTurnSchema>>;

export const stepCursorSchema = z.object({
  turn: turnIdSchema,
  stepIndex: z.number().int().nonnegative()
});
export type StepCursor = Readonly<z.infer<typeof stepCursorSchema>>;
