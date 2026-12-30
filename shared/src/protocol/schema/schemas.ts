// What each message carries, checked where it arrives: one zod schema per name. The maps in `protocol-map.ts` are read from
// these.
import { z } from "zod";

import type { ChatId, ModelId, TurnId } from "@/shared/src/model.ts";
import { clipIdSchema, clipStateSchema } from "@/shared/src/protocol/messaging/clips.ts";
import { WalkthroughMessage } from "@/shared/src/protocol/messaging/protocol-map.ts";
import type {
  AnswerNarrationFailedView,
  AnswerNarrationView,
  ChatView,
  FocusPromptView,
  InsertPromptView,
  NarrationFailedView,
  NarrationView,
  StepView,
  VoiceTypingView
} from "@/shared/src/protocol/messaging/views.ts";
import { isRecord } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

import { agentId, effortId } from "./ids.ts";

/**
 * Whose model and effort a pick changes: questions in the chat, or about a step. Left out means the chat's, which a
 * step follows until it is given its own.
 */
export const ChoiceScope = {
  CHAT: "chat",
  STEP: "step"
} as const;
const choiceScopeSchema = z.enum(ChoiceScope);
export type ChoiceScope = z.infer<typeof choiceScopeSchema>;

/** What a message that carries nothing reads as, whatever else came with its name. */
const nothingSchema = z.unknown().transform(() => undefined);
const stepIndexSchema = z.number().int().nonnegative();
const textFieldsSchema = z.object({ text: z.string() });
// Taken as it comes: a blank or padded id names no chat
const recentFieldsSchema = z.object({ id: z.custom<ChatId>(value => typeof value === "string") });
const turnFieldsSchema = z.object({ turn: z.custom<TurnId>(value => Number.isInteger(value)) });
const clipFieldsSchema = z.object({ clip: clipIdSchema });

/** Page to host. */
export const PAGE_SCHEMAS = {
  [WalkthroughMessage.READY]: nothingSchema,
  [WalkthroughMessage.ASK]: textFieldsSchema,
  [WalkthroughMessage.STEP_REPLY]: textFieldsSchema,
  [WalkthroughMessage.GO_TO]: turnFieldsSchema.extend({ stepIndex: stepIndexSchema }),
  [WalkthroughMessage.RELOAD_FROM]: turnFieldsSchema.extend({ step: stepIndexSchema }),
  [WalkthroughMessage.REQUEST_CHANGE]: textFieldsSchema,
  [WalkthroughMessage.SET_AUTO_REGENERATE]: z.object({ isOn: z.boolean() }),
  [WalkthroughMessage.REFRESH_PADE]: nothingSchema,
  [WalkthroughMessage.SET_MODEL]: z.object({
    agent: z.string().transform(agentId),
    /** A model id, or blank for the agent's own default; taken as it comes. */
    model: z.custom<ModelId | "">(value => typeof value === "string"),
    scope: choiceScopeSchema.optional()
  }),
  [WalkthroughMessage.SET_EFFORT]: z.object({
    effort: z.string().transform(effortId),
    scope: choiceScopeSchema.optional()
  }),
  [WalkthroughMessage.ADD_AGENT]: nothingSchema,
  [WalkthroughMessage.MANAGE_MODELS]: nothingSchema,
  [WalkthroughMessage.OPEN_RECENT]: recentFieldsSchema,
  [WalkthroughMessage.DELETE_RECENT]: recentFieldsSchema,
  [WalkthroughMessage.CLEAR_RECENTS]: nothingSchema,
  [WalkthroughMessage.NARRATION_FOCUS]: z.object({ sentence: z.number().int() }),
  [WalkthroughMessage.OPEN_LINK]: z.object({ url: z.string() }),
  [WalkthroughMessage.OPEN_DIAGRAM]: z.object({ source: z.string() }),
  [WalkthroughMessage.NEXT]: nothingSchema,
  [WalkthroughMessage.PREVIOUS]: nothingSchema,
  [WalkthroughMessage.CANCEL]: nothingSchema,
  [WalkthroughMessage.RESET]: nothingSchema,
  [WalkthroughMessage.MIC]: nothingSchema,
  [WalkthroughMessage.NARRATE]: nothingSchema,
  [WalkthroughMessage.TOGGLE_EDITOR]: nothingSchema,
  [WalkthroughMessage.NARRATE_ANSWER]: turnFieldsSchema,
  [WalkthroughMessage.CLIP_PLAY]: clipFieldsSchema,
  [WalkthroughMessage.CLIP_PAUSE]: clipFieldsSchema,
  [WalkthroughMessage.CLIP_STOP]: clipFieldsSchema,
  [WalkthroughMessage.CLIP_SEEK]: clipFieldsSchema.extend({ seconds: z.number().nonnegative() }),
  [WalkthroughMessage.CARD_HEIGHT]: z.object({ pixels: z.number().positive() })
};

/** A view the host built itself: only that it is an object is checked. */
function hostView<View>() {
  return z.custom<View>(isRecord);
}

/** Host to page. */
export const HOST_SCHEMAS = {
  [WalkthroughMessage.STATE]: hostView<ChatView>(),
  [WalkthroughMessage.ANSWER_NARRATION]: hostView<AnswerNarrationView>(),
  [WalkthroughMessage.ANSWER_NARRATION_FAILED]: hostView<AnswerNarrationFailedView>(),
  [WalkthroughMessage.FOCUS_PROMPT]: hostView<FocusPromptView>(),
  [WalkthroughMessage.INSERT_PROMPT]: hostView<InsertPromptView>(),
  [WalkthroughMessage.VOICE_TYPING]: hostView<VoiceTypingView>(),
  [WalkthroughMessage.CLIP_STATE]: clipStateSchema,
  [WalkthroughMessage.STEP]: hostView<StepView>(),
  [WalkthroughMessage.NARRATION]: hostView<NarrationView>(),
  [WalkthroughMessage.NARRATION_FAILED]: hostView<NarrationFailedView>(),
  [WalkthroughMessage.FOCUS_REPLY]: nothingSchema
};
