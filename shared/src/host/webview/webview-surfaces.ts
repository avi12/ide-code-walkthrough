import type { ChatHostMessage, StepHostMessage } from "@/shared/src/protocol/index.ts";
import { WalkthroughMessage } from "@/shared/src/protocol/messaging/protocol-map.ts";

import type { ChatSurface, StepSurface } from "./surfaces.ts";

/** The chat's page behind a line that carries messages: each update is one message of the chat's union. */
export function webviewChatSurface(post: (message: ChatHostMessage) => void) {
  return {
    showState(data) {
      post({
        type: WalkthroughMessage.STATE,
        data
      });
    },
    showAnswerNarration(data) {
      post({
        type: WalkthroughMessage.ANSWER_NARRATION,
        data
      });
    },
    showAnswerNarrationFailed(data) {
      post({
        type: WalkthroughMessage.ANSWER_NARRATION_FAILED,
        data
      });
    },
    focusPrompt(data) {
      post({
        type: WalkthroughMessage.FOCUS_PROMPT,
        data
      });
    },
    insertPrompt(data) {
      post({
        type: WalkthroughMessage.INSERT_PROMPT,
        data
      });
    },
    showVoiceTyping(data) {
      post({
        type: WalkthroughMessage.VOICE_TYPING,
        data
      });
    },
    showClip(data) {
      post({
        type: WalkthroughMessage.CLIP_STATE,
        data
      });
    }
  } satisfies ChatSurface;
}

/** The step card's page behind a line that carries messages. */
export function webviewStepSurface(post: (message: StepHostMessage) => void) {
  return {
    showStep(data) {
      post({
        type: WalkthroughMessage.STEP,
        data
      });
    },
    showNarration(data) {
      post({
        type: WalkthroughMessage.NARRATION,
        data
      });
    },
    showNarrationFailed(data) {
      post({
        type: WalkthroughMessage.NARRATION_FAILED,
        data
      });
    },
    showClip(data) {
      post({
        type: WalkthroughMessage.CLIP_STATE,
        data
      });
    },
    focusReply() {
      post({ type: WalkthroughMessage.FOCUS_REPLY });
    }
  } satisfies StepSurface;
}
