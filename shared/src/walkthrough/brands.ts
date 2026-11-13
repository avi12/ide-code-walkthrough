// Smart constructors for the brands in `../model.ts`: each returns the branded value, or `undefined` when the input
// is not one. A bare string or number becomes a brand only through here.
import type { Brand } from "@/shared/src/brand.ts";
import type {
  ChatId,
  LineNumber,
  LineRange,
  ModelId,
  ProjectPath,
  SessionId,
  TurnId,
  VoiceName
} from "@/shared/src/model.ts";

const MAX_LINE_NUMBER = 2_147_483_647;
const ABSOLUTE_PATH = /^([A-Za-z]:)?\//;
const CURRENT_FOLDER_PREFIX = "./";

/** A speaking rate offset in percent, -50..100 (0 is the voice's normal speed). */
export type RatePercent = Brand<number, "RatePercent">;
export const MIN_RATE_PERCENT = -50;
export const MAX_RATE_PERCENT = 100;

export const DEFAULT_VOICE = "en-US-AriaNeural" as VoiceName;
export const NORMAL_RATE = 0 as RatePercent;

function trimmedOrUndefined(text: string | undefined) {
  const trimmed = text?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
}

export function lineNumber(value: number) {
  const isLineNumber = Number.isInteger(value) && value >= 1 && value <= MAX_LINE_NUMBER;
  return (isLineNumber ? (value as LineNumber) : undefined) satisfies LineNumber | undefined;
}

export function lineRange({ start, end }: { start: number; end: number }) {
  const first = lineNumber(start);
  const last = lineNumber(end);
  const isInvalidRange = first === undefined || last === undefined || last < first;
  if (isInvalidRange) {
    return undefined;
  }

  return {
    start: first,
    end: last
  } satisfies LineRange | undefined;
}

export function ratePercent(value: number) {
  const isInRange = Number.isInteger(value) && value >= MIN_RATE_PERCENT && value <= MAX_RATE_PERCENT;
  return (isInRange ? (value as RatePercent) : undefined) satisfies RatePercent | undefined;
}

/** Forward slashes, no leading `./`; an absolute path, a drive path or a `..` segment is rejected. */
export function projectPath(raw: string) {
  const slashed = raw.trim().replaceAll("\\", "/");
  const normalized = slashed.startsWith(CURRENT_FOLDER_PREFIX) ? slashed.slice(CURRENT_FOLDER_PREFIX.length) : slashed;
  const isEscaping = normalized.split("/").includes("..");
  const isInvalid = normalized === "" || ABSOLUTE_PATH.test(normalized) || isEscaping;
  return (isInvalid ? undefined : (normalized as ProjectPath)) satisfies ProjectPath | undefined;
}

/** The model name trimmed; blank is never a model. */
export function modelId(text: string | undefined) {
  return trimmedOrUndefined(text) as ModelId | undefined;
}

export function sessionId(text: string | undefined) {
  return trimmedOrUndefined(text) as SessionId | undefined;
}

export function voiceName(text: string | undefined) {
  return trimmedOrUndefined(text) as VoiceName | undefined;
}

export function chatId(text: string | undefined) {
  return trimmedOrUndefined(text) as ChatId | undefined;
}

export function newChatId() {
  return crypto.randomUUID() as ChatId;
}

export function turnId(value: number) {
  return (Number.isSafeInteger(value) ? (value as TurnId) : undefined) satisfies TurnId | undefined;
}
