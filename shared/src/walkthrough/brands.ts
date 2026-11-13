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

const trimmedOrUndefined = (text: string | undefined) => {
  const trimmed = text?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
};

export const lineNumber = (value: number) => {
  const isLineNumber = Number.isInteger(value) && value >= 1 && value <= MAX_LINE_NUMBER;
  return (isLineNumber ? (value as LineNumber) : undefined) satisfies LineNumber | undefined;
};

export const lineRange = (start: number, end: number) => {
  const first = lineNumber(start);
  const last = lineNumber(end);
  if (first === undefined || last === undefined || last < first) {
    return undefined;
  }

  return {
    start: first,
    end: last
  } satisfies LineRange | undefined;
};

export const ratePercent = (value: number) => {
  const isInRange = Number.isInteger(value) && value >= MIN_RATE_PERCENT && value <= MAX_RATE_PERCENT;
  return (isInRange ? (value as RatePercent) : undefined) satisfies RatePercent | undefined;
};

/** Forward slashes, no leading `./`; an absolute path, a drive path or a `..` segment is rejected. */
export const projectPath = (raw: string) => {
  const slashed = raw.trim().replaceAll("\\", "/");
  const normalized = slashed.startsWith(CURRENT_FOLDER_PREFIX) ? slashed.slice(CURRENT_FOLDER_PREFIX.length) : slashed;
  const isEscaping = normalized.split("/").includes("..");
  const isInvalid = normalized === "" || ABSOLUTE_PATH.test(normalized) || isEscaping;
  return (isInvalid ? undefined : (normalized as ProjectPath)) satisfies ProjectPath | undefined;
};

/** The model name trimmed; blank is never a model. */
export const modelId = (text: string | undefined) => trimmedOrUndefined(text) as ModelId | undefined;

export const sessionId = (text: string | undefined) => trimmedOrUndefined(text) as SessionId | undefined;

export const voiceName = (text: string | undefined) => trimmedOrUndefined(text) as VoiceName | undefined;

export const chatId = (text: string | undefined) => trimmedOrUndefined(text) as ChatId | undefined;

export const newChatId = () => crypto.randomUUID() as ChatId;

export const turnId = (value: number) =>
  (Number.isSafeInteger(value) ? (value as TurnId) : undefined) satisfies TurnId | undefined;
