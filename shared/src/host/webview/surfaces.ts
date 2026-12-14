import type {
  AnswerNarrationFailedView,
  AnswerNarrationView,
  ChatView,
  ClipStateView,
  FocusPromptView,
  InsertPromptView,
  NarrationFailedView,
  NarrationView,
  StepView,
  VoiceTypingView
} from "@/shared/src/protocol/index.ts";

/** What the host tells the clip's listeners: how the clip it plays is going. */
export interface ClipSurface {
  /** Sent when the clip changes and about ten times a second while it plays. */
  showClip(view: ClipStateView): void;
}

/** What the host tells the chat, wherever it is drawn: the page of a webview, or the IDE's own parts. */
export interface ChatSurface extends ClipSurface {
  showState(view: ChatView): void;
  showAnswerNarration(view: AnswerNarrationView): void;
  showAnswerNarrationFailed(view: AnswerNarrationFailedView): void;
  focusPrompt(view: FocusPromptView): void;
  /** Puts text in the prompt where the cursor is. */
  insertPrompt(view: InsertPromptView): void;
  /** Draws the mic button for where voice typing is. */
  showVoiceTyping(view: VoiceTypingView): void;
}

/** What the host tells the step card, wherever it is drawn. */
export interface StepSurface extends ClipSurface {
  showStep(view: StepView): void;
  showNarration(view: NarrationView): void;
  showNarrationFailed(view: NarrationFailedView): void;
  focusReply(): void;
}

/** A clip state reaches the chat and the step card alike, as the one clip plays for both. */
export function clipStateTo(surfaces: { chat: ClipSurface; step: ClipSurface }) {
  return (view: ClipStateView) => {
    surfaces.chat.showClip(view);
    surfaces.step.showClip(view);
  };
}
