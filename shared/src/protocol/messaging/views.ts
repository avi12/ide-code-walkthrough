// What the host renders into the webviews, mirroring the Kotlin `ChatView` and `StepView`. Serialised as JSON. The pages
// trust what the host built (see `schemas.ts`), so these schemas declare the types and check them in tests.
import { z } from "zod";

import {
  chatIdSchema,
  modelIdSchema,
  reliedPathSchema,
  roleSchema,
  stepCursorSchema,
  stepMessageSchema,
  turnIdSchema
} from "@/shared/src/model.ts";
import { audioFormatSchema } from "@/shared/src/narration/speech/types.ts";
import type { SubtitleSpan } from "@/shared/src/narration/text/sentences.ts";
import { draftKeySchema } from "@/shared/src/protocol/schema/draft-key.ts";
import {
  areaIdSchema,
  effortIdSchema,
  epochMillisecondsSchema,
  millisecondsSchema,
  stepKeySchema,
  viewAgentIdSchema
} from "@/shared/src/protocol/schema/ids.ts";

/** A PADE session that opened this window: `connected` takes change requests, `found` cannot. */
export const PadeStatus = {
  CONNECTED: "connected",
  FOUND: "found"
} as const;
export const padeStatusSchema = z.enum(PadeStatus);
export type PadeStatus = z.infer<typeof padeStatusSchema>;

/** An area as the page shows it: the id of a common one picks its colour (blank for a project's own). */
export const areaViewSchema = z.object({
  id: areaIdSchema,
  label: z.string().min(1)
});
export type AreaView = Readonly<z.infer<typeof areaViewSchema>>;

/** What marks an API agent's picture: paid by key and sending code out, or running on this machine. */
export const AgentBadge = {
  KEY: "key",
  LOCAL: "local"
} as const;
export const agentBadgeSchema = z.enum(AgentBadge);
export type AgentBadge = z.infer<typeof agentBadgeSchema>;

/** The sentinel `model` id that means the agent picks its own default model. */
export const AGENT_DEFAULT_MODEL = "";

const modelOrDefaultSchema = z.union([modelIdSchema, z.literal(AGENT_DEFAULT_MODEL)]);

/** An agent with one of its models; `model` is blank for the agent's own default. */
export const modelOptionSchema = z.object({
  agent: viewAgentIdSchema,
  agentName: z.string(),
  model: modelOrDefaultSchema,
  /** The model's name as people know it; blank with `model`. */
  modelName: z.string(),
  /** With a blank `model`, the name of the one the agent then answers with, where it can be told. */
  defaultName: z.exactOptional(z.string()),
  /** Its logo among the view's `icons`; absent until one is downloaded, and where there is none. */
  icon: z.exactOptional(z.string()),
  badge: z.exactOptional(agentBadgeSchema)
});
export type ModelOption = Readonly<z.infer<typeof modelOptionSchema>>;

export const modelViewSchema = z.object({
  current: modelOptionSchema.readonly(),
  options: z.array(modelOptionSchema.readonly()).readonly(),
  /** The logos the options show, each once, as data URLs. */
  icons: z.exactOptional(z.record(z.string(), z.string()).readonly()),
  /** Whether the host can add agents, so the list ends with a row that does. */
  canAddAgent: z.exactOptional(z.boolean()),
  /** Whether the IDE has an editor of language models, so the list ends with a row that opens it. */
  canManageModels: z.exactOptional(z.boolean())
});
export type ModelView = Readonly<z.infer<typeof modelViewSchema>>;

export const effortLevelSchema = z.object({
  id: effortIdSchema,
  label: z.string()
});
export type EffortLevel = Readonly<z.infer<typeof effortLevelSchema>>;

export const effortViewSchema = z.object({
  current: effortIdSchema,
  levels: z.array(effortLevelSchema.readonly()).readonly()
});
export type EffortView = Readonly<z.infer<typeof effortViewSchema>>;

export const recentViewSchema = z.object({
  id: chatIdSchema,
  title: z.string(),
  updatedAt: epochMillisecondsSchema,
  agentName: z.string().nullable()
});
export type RecentView = Readonly<z.infer<typeof recentViewSchema>>;

export const stepLinkViewSchema = z.object({
  title: z.string(),
  location: z.string(),
  area: areaViewSchema.readonly().nullable()
});
export type StepLinkView = Readonly<z.infer<typeof stepLinkViewSchema>>;

export const walkthroughViewSchema = z.object({
  title: z.string(),
  summary: z.string(),
  steps: z.array(stepLinkViewSchema.readonly()).readonly()
});
export type WalkthroughView = Readonly<z.infer<typeof walkthroughViewSchema>>;

export const turnViewSchema = z.object({
  id: turnIdSchema,
  role: roleSchema,
  text: z.string(),
  walkthrough: walkthroughViewSchema.readonly().nullable()
});
export type TurnView = Readonly<z.infer<typeof turnViewSchema>>;

/** The earliest step whose code changed since the walkthrough was written; a reload starts here. */
export const staleFromViewSchema = z.object({
  turn: turnIdSchema,
  /** 0-based index of the step. */
  step: z.number().int().nonnegative(),
  changed: z.array(reliedPathSchema).readonly()
});
export type StaleFromView = Readonly<z.infer<typeof staleFromViewSchema>>;

export const chatViewSchema = z.object({
  turns: z.array(turnViewSchema.readonly()).readonly(),
  cursor: stepCursorSchema.readonly().nullable(),
  stepCount: z.number().int().nonnegative(),
  currentStepTitle: z.string().nullable(),
  isBusy: z.boolean(),
  progress: z.string().nullable(),
  streamingText: z.string(),
  agentName: z.string().nullable(),
  model: modelViewSchema.readonly().nullable(),
  effort: effortViewSchema.readonly().nullable(),
  recents: z.array(recentViewSchema.readonly()).readonly(),
  isAutoRegenerate: z.boolean(),
  padeStatus: padeStatusSchema.nullable(),
  isMicEnabled: z.boolean(),
  isStepShownInEditor: z.exactOptional(z.boolean()),
  /** Absent when nothing the walkthrough relies on has changed. */
  staleFrom: z.exactOptional(staleFromViewSchema.readonly())
});
export type ChatView = Readonly<z.infer<typeof chatViewSchema>>;

export const stepViewSchema = z.object({
  key: stepKeySchema,
  /** Which unsent reply the card's box holds. */
  draft: draftKeySchema.readonly(),
  title: z.string(),
  explanation: z.string(),
  mermaid: z.string().nullable(),
  location: z.string(),
  area: areaViewSchema.readonly().nullable(),
  index: z.number().int().nonnegative(),
  count: z.number().int().positive(),
  isNarrationEnabled: z.boolean(),
  isAutoPlay: z.boolean(),
  thread: z.array(stepMessageSchema.readonly()).readonly(),
  /** What the agent is doing while it answers this step's question. */
  progress: z.string().nullable(),
  model: modelViewSchema.readonly().nullable(),
  effort: effortViewSchema.readonly().nullable(),
  /** Whether a change to the step can be sent to a running PADE session. */
  canRequestChange: z.boolean(),
  /** Present when this is the earliest step whose code changed. */
  staleFrom: z.exactOptional(staleFromViewSchema.readonly())
});
export type StepView = Readonly<z.infer<typeof stepViewSchema>>;

export type { SubtitleSpan };

const subtitleSpanViewSchema: z.ZodType<SubtitleSpan> = z.object({
  text: z.string(),
  word: z.number().int().min(-1)
});

export const narrationViewSchema = z.object({
  key: stepKeySchema,
  mimeType: audioFormatSchema,
  /** Base64 of the audio. */
  audio: z.string(),
  spans: z.array(subtitleSpanViewSchema).readonly(),
  /** Start of each word in milliseconds from the start of the audio, indexed by `SubtitleSpan.word`. */
  starts: z.array(millisecondsSchema).readonly()
});
export type NarrationView = Readonly<z.infer<typeof narrationViewSchema>>;

export const narrationFailedViewSchema = z.object({
  key: stepKeySchema,
  message: z.string()
});
export type NarrationFailedView = Readonly<z.infer<typeof narrationFailedViewSchema>>;

/** The audio of an answer's text, for the chat page to play under that answer. */
export const answerNarrationViewSchema = z.object({
  turn: turnIdSchema,
  mimeType: audioFormatSchema,
  /** Base64 of the audio. */
  audio: z.string()
});
export type AnswerNarrationView = Readonly<z.infer<typeof answerNarrationViewSchema>>;

export const answerNarrationFailedViewSchema = z.object({
  turn: turnIdSchema,
  message: z.string()
});
export type AnswerNarrationFailedView = Readonly<z.infer<typeof answerNarrationFailedViewSchema>>;

export const focusPromptViewSchema = z.object({
  text: z.string().nullable()
});
export type FocusPromptView = Readonly<z.infer<typeof focusPromptViewSchema>>;

/** Text to put in the chat's prompt where the cursor is, replacing what is selected: what voice typing heard. */
export const insertPromptViewSchema = z.object({
  text: z.string()
});
export type InsertPromptView = Readonly<z.infer<typeof insertPromptViewSchema>>;

/** Where voice typing is; the mic button is drawn from it. */
export const VoiceTypingState = {
  IDLE: "idle",
  /** Pressed; the microphone is opening. */
  STARTING: "starting",
  LISTENING: "listening",
  TRANSCRIBING: "transcribing"
} as const;
export type VoiceTypingState = (typeof VoiceTypingState)[keyof typeof VoiceTypingState];

export const voiceTypingViewSchema = z.object({
  state: z.enum(VoiceTypingState),
  /** How loud the microphone is while listening, from 0 to 1, for a meter. */
  level: z.number().min(0).max(1),
  /** How much of the speech model is downloaded, the first time; null when it is not downloading. */
  downloadPercent: z.number().int().min(0).max(100).nullable()
});
export type VoiceTypingView = Readonly<z.infer<typeof voiceTypingViewSchema>>;
