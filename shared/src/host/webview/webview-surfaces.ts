import type { ChatHostMessage, StepHostMessage } from "@/shared/src/protocol/index.ts";
import { WalkthroughMessage } from "@/shared/src/protocol/messaging/protocol-map.ts";

import type { ChatSurface, StepSurface } from "./surfaces.ts";

type HostMessage = ChatHostMessage | StepHostMessage;
type DataOf = { [Message in Extract<HostMessage, { readonly data: unknown }> as Message["type"]]: Message["data"] };
type DataMessage<Name extends keyof DataOf> = {
  [Key in Name]: {
    readonly type: Key;
    readonly data: DataOf[Key];
  };
}[Name];

/** Makes the method that posts its argument as the data of one kind of message. */
function posting<Name extends keyof DataOf>(post: (message: DataMessage<Name>) => void) {
  return <Type extends Name>(type: Type) =>
    (data: DataOf[Type]) =>
      post({
        type,
        data
      });
}

/** The chat's page behind a line that carries messages: each update is one message of the chat's union. */
export function webviewChatSurface(post: (message: ChatHostMessage) => void) {
  const to = posting<ChatHostMessage["type"]>(post);
  return {
    showState: to(WalkthroughMessage.STATE),
    showAnswerNarration: to(WalkthroughMessage.ANSWER_NARRATION),
    showAnswerNarrationFailed: to(WalkthroughMessage.ANSWER_NARRATION_FAILED),
    focusPrompt: to(WalkthroughMessage.FOCUS_PROMPT),
    insertPrompt: to(WalkthroughMessage.INSERT_PROMPT),
    showVoiceTyping: to(WalkthroughMessage.VOICE_TYPING),
    showClip: to(WalkthroughMessage.CLIP_STATE)
  } satisfies ChatSurface;
}

/** The step card's page behind a line that carries messages. */
export function webviewStepSurface(post: (message: StepHostMessage) => void) {
  const to = posting<Exclude<StepHostMessage["type"], typeof WalkthroughMessage.FOCUS_REPLY>>(post);
  return {
    showStep: to(WalkthroughMessage.STEP),
    showNarration: to(WalkthroughMessage.NARRATION),
    showNarrationFailed: to(WalkthroughMessage.NARRATION_FAILED),
    showClip: to(WalkthroughMessage.CLIP_STATE),
    focusReply: () => post({ type: WalkthroughMessage.FOCUS_REPLY })
  } satisfies StepSurface;
}
