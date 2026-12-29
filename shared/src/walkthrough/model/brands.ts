// Smart constructors for the brands in `../model.ts`: each returns the branded value, or `undefined` when the input
// is not one. A bare string or number becomes a brand only through here.
import { z } from "zod";

import { brand } from "@/shared/src/brand.ts";
import type { ChatId, ProjectPath, VoiceName } from "@/shared/src/model.ts";
import {
  chatIdSchema,
  contentHashSchema,
  lineNumberSchema,
  lineRangeSchema,
  modelIdSchema,
  normalizedProjectPath,
  outputDeviceSchema,
  reliedPathSchema,
  sessionIdSchema,
  slashedPath,
  turnIdSchema,
  voiceNameSchema
} from "@/shared/src/model.ts";

export const MIN_RATE_PERCENT = -50;
export const MAX_RATE_PERCENT = 100;
/** A speaking rate offset in percent, -50..100 (0 is the voice's normal speed). */
export const ratePercentSchema = z.number().int().min(MIN_RATE_PERCENT).max(MAX_RATE_PERCENT).brand<"RatePercent">();
export type RatePercent = z.infer<typeof ratePercentSchema>;

export const DEFAULT_VOICE = brand<VoiceName>("en-US-AriaNeural");
export const NORMAL_RATE = brand<RatePercent>(0);

export function lineNumber(value: number) {
  return lineNumberSchema.safeParse(value).data;
}

export function lineRange({ start, end }: { start: number; end: number }) {
  return lineRangeSchema.safeParse({
    start,
    end
  }).data;
}

export function ratePercent(value: number) {
  return ratePercentSchema.safeParse(value).data;
}

/** Forward slashes, no leading `./`; an absolute path, a drive path or a `..` segment is rejected. */
export function projectPath(raw: string) {
  const normalized = normalizedProjectPath(raw);
  return normalized === undefined ? undefined : brand<ProjectPath>(normalized);
}

/** The model name trimmed; blank is never a model. */
export function modelId(text: string | undefined) {
  return modelIdSchema.safeParse(text).data;
}

export function sessionId(text: string | undefined) {
  return sessionIdSchema.safeParse(text).data;
}

export function voiceName(text: string | undefined) {
  return voiceNameSchema.safeParse(text).data;
}

export function outputDevice(text: string | undefined) {
  return outputDeviceSchema.safeParse(text).data;
}

export function chatId(text: string | undefined) {
  return chatIdSchema.safeParse(text).data;
}

export function newChatId() {
  return brand<ChatId>(crypto.randomUUID());
}

export function turnId(value: number) {
  return turnIdSchema.safeParse(value).data;
}

export function contentHash(text: string) {
  return contentHashSchema.safeParse(text).data;
}

/** Forward slashes, never blank. */
export function reliedPath(raw: string) {
  return reliedPathSchema.safeParse(slashedPath(raw)).data;
}
