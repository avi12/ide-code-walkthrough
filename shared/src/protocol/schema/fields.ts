// What each message with a flat payload carries; the types of `protocol-map.ts` are read from these.
import { z } from "zod";

import type { ChatId, ModelId, TurnId } from "@/shared/src/model.ts";
import { clipIdSchema } from "@/shared/src/protocol/messaging/clips.ts";

import { agentId, effortId } from "./ids.ts";

/**
 * Whose model and effort a pick changes: questions in the chat, or about a step. Left out means the chat's, which a
 * step follows until it is given its own.
 */
export const ChoiceScope = {
  CHAT: "chat",
  STEP: "step"
} as const;
export const choiceScopeSchema = z.enum(ChoiceScope);
export type ChoiceScope = z.infer<typeof choiceScopeSchema>;

const stepIndexSchema = z.number().int().nonnegative();
/** A model id, or blank for the agent's own default; taken as it comes. */
export const modelChoiceSchema = z.custom<ModelId | "">(value => typeof value === "string");

export const textFieldsSchema = z.object({
  text: z.string()
});
export type TextFields = Readonly<z.infer<typeof textFieldsSchema>>;

export const recentFieldsSchema = z.object({
  // Taken as it comes: a blank or padded id names no chat
  id: z.custom<ChatId>(value => typeof value === "string")
});
export type RecentFields = Readonly<z.infer<typeof recentFieldsSchema>>;

export const turnFieldsSchema = z.object({
  turn: z.custom<TurnId>(value => Number.isInteger(value))
});
export type TurnFields = Readonly<z.infer<typeof turnFieldsSchema>>;

export const goToFieldsSchema = turnFieldsSchema.extend({
  stepIndex: stepIndexSchema
});
export type GoToFields = Readonly<z.infer<typeof goToFieldsSchema>>;

export const reloadFromFieldsSchema = turnFieldsSchema.extend({
  step: stepIndexSchema
});
export type ReloadFromFields = Readonly<z.infer<typeof reloadFromFieldsSchema>>;

export const clipFieldsSchema = z.object({
  clip: clipIdSchema
});
export type ClipFields = Readonly<z.infer<typeof clipFieldsSchema>>;

export const clipSeekFieldsSchema = clipFieldsSchema.extend({
  seconds: z.number().nonnegative()
});
export type ClipSeekFields = Readonly<z.infer<typeof clipSeekFieldsSchema>>;

export const setModelFieldsSchema = z.object({
  agent: z.string().transform(agentId),
  model: modelChoiceSchema,
  scope: choiceScopeSchema.optional()
});
export type SetModelFields = Readonly<z.infer<typeof setModelFieldsSchema>>;

export const setEffortFieldsSchema = z.object({
  effort: z.string().transform(effortId),
  scope: choiceScopeSchema.optional()
});
export type SetEffortFields = Readonly<z.infer<typeof setEffortFieldsSchema>>;

export const autoRegenerateFieldsSchema = z.object({
  isOn: z.boolean()
});
export type AutoRegenerateFields = Readonly<z.infer<typeof autoRegenerateFieldsSchema>>;

export const narrationFocusFieldsSchema = z.object({
  sentence: z.number().int()
});
export type NarrationFocusFields = Readonly<z.infer<typeof narrationFocusFieldsSchema>>;

export const openLinkFieldsSchema = z.object({
  url: z.string()
});
export type OpenLinkFields = Readonly<z.infer<typeof openLinkFieldsSchema>>;

export const openDiagramFieldsSchema = z.object({
  source: z.string()
});
export type OpenDiagramFields = Readonly<z.infer<typeof openDiagramFieldsSchema>>;

export const cardHeightFieldsSchema = z.object({
  pixels: z.number().positive()
});
export type CardHeightFields = Readonly<z.infer<typeof cardHeightFieldsSchema>>;
