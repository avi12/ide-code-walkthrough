// What each message carries, checked where it arrives: one zod schema per name of the maps in `protocol-map.ts`.
import { z } from "zod";

import { clipStateSchema } from "@/shared/src/protocol/messaging/clips.ts";
import type {
  GetDataType,
  HostProtocolMap,
  WalkthroughProtocolMap
} from "@/shared/src/protocol/messaging/protocol-map.ts";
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

import {
  autoRegenerateFieldsSchema,
  cardHeightFieldsSchema,
  clipFieldsSchema,
  clipSeekFieldsSchema,
  goToFieldsSchema,
  narrationFocusFieldsSchema,
  openDiagramFieldsSchema,
  openLinkFieldsSchema,
  recentFieldsSchema,
  reloadFromFieldsSchema,
  setEffortFieldsSchema,
  setModelFieldsSchema,
  textFieldsSchema,
  turnFieldsSchema
} from "./fields.ts";

type Schemas<Map> = {
  readonly [Name in keyof Map]: z.ZodType<GetDataType<Map[Name]>>;
};

/** A view the host built itself: only that it is an object is checked. */
function hostView<View>() {
  return z.custom<View>(isRecord);
}

/** What a message that carries nothing reads as, whatever else came with its name. */
const nothingSchema = z.unknown().transform(() => undefined);

/** Page to host. */
export const PAGE_SCHEMAS: Schemas<WalkthroughProtocolMap> = {
  [WalkthroughMessage.READY]: nothingSchema,
  [WalkthroughMessage.ASK]: textFieldsSchema,
  [WalkthroughMessage.STEP_REPLY]: textFieldsSchema,
  [WalkthroughMessage.GO_TO]: goToFieldsSchema,
  [WalkthroughMessage.RELOAD_FROM]: reloadFromFieldsSchema,
  [WalkthroughMessage.REQUEST_CHANGE]: textFieldsSchema,
  [WalkthroughMessage.SET_AUTO_REGENERATE]: autoRegenerateFieldsSchema,
  [WalkthroughMessage.REFRESH_PADE]: nothingSchema,
  [WalkthroughMessage.SET_MODEL]: setModelFieldsSchema,
  [WalkthroughMessage.SET_EFFORT]: setEffortFieldsSchema,
  [WalkthroughMessage.ADD_AGENT]: nothingSchema,
  [WalkthroughMessage.MANAGE_MODELS]: nothingSchema,
  [WalkthroughMessage.OPEN_RECENT]: recentFieldsSchema,
  [WalkthroughMessage.DELETE_RECENT]: recentFieldsSchema,
  [WalkthroughMessage.CLEAR_RECENTS]: nothingSchema,
  [WalkthroughMessage.NARRATION_FOCUS]: narrationFocusFieldsSchema,
  [WalkthroughMessage.OPEN_LINK]: openLinkFieldsSchema,
  [WalkthroughMessage.OPEN_DIAGRAM]: openDiagramFieldsSchema,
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
  [WalkthroughMessage.CLIP_SEEK]: clipSeekFieldsSchema,
  [WalkthroughMessage.CARD_HEIGHT]: cardHeightFieldsSchema
};

/** Host to page. */
export const HOST_SCHEMAS: Schemas<HostProtocolMap> = {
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
