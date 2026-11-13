// The wire protocol between the extension host and the two webviews, as discriminated unions on `type`.
import type { ChatId, ModelId, TurnId } from "@/shared/src/model.ts";

import type { AgentId, EffortId } from "./ids.ts";
import type { ChatView, FocusPromptView, NarrationFailedView, NarrationView, ReplyTarget, StepView } from "./views.ts";

/** Webview to host. Mirrors the Kotlin `PageMessage` (minus the JCEF-only tooltip, cursor and height) plus `ready`. */
export type WebviewMessage =
  | { readonly type: "ready" }
  | {
      readonly type: "ask";
      readonly text: string;
    }
  | {
      readonly type: "stepReply";
      readonly text: string;
    }
  | {
      readonly type: "goTo";
      readonly turn: TurnId;
      readonly stepIndex: number;
    }
  | {
      readonly type: "setTarget";
      readonly target: ReplyTarget;
    }
  | {
      readonly type: "setModel";
      readonly agent: AgentId;
      readonly model: ModelId | "";
    }
  | {
      readonly type: "setEffort";
      readonly effort: EffortId;
    }
  | {
      readonly type: "openRecent";
      readonly id: ChatId;
    }
  | {
      readonly type: "deleteRecent";
      readonly id: ChatId;
    }
  | { readonly type: "clearRecents" }
  | {
      readonly type: "narrationFocus";
      readonly sentence: number;
    }
  | {
      readonly type: "openLink";
      readonly url: string;
    }
  | { readonly type: "next" }
  | { readonly type: "previous" }
  | { readonly type: "cancel" }
  | { readonly type: "reset" }
  | { readonly type: "mic" }
  | { readonly type: "narrate" }
  /** The chat page opened the microphone and speakers the host asked for in `voiceOpen`. */
  | { readonly type: "voiceDevicesReady" }
  | {
      readonly type: "voiceDevicesFailed";
      readonly reason: string;
    }
  /** Base64 of 16-bit little-endian PCM at 16 kHz from the microphone. */
  | {
      readonly type: "voiceMic";
      readonly pcm: string;
    }
  /** The speakers started or finished playing what the host sent with `voiceAudio`. */
  | {
      readonly type: "voiceSpeaking";
      readonly isSpeaking: boolean;
    };

export type WebviewMessageType = WebviewMessage["type"];

/** Host to the chat webview. */
export type ChatHostMessage =
  | {
      readonly type: "state";
      readonly data: ChatView;
    }
  | {
      readonly type: "focusPrompt";
      readonly data: FocusPromptView;
    }
  /** Open the microphone and speakers; `workletUri` is the microphone processor script the page may load. */
  | {
      readonly type: "voiceOpen";
      readonly workletUri: string;
    }
  /** Base64 of 16-bit little-endian PCM at 24 kHz for the speakers. */
  | {
      readonly type: "voiceAudio";
      readonly pcm: string;
    }
  /** Drop whatever the speakers have queued (the user talked over Gemini). */
  | { readonly type: "voiceFlush" }
  | { readonly type: "voiceClose" };

/** Host to the step webview. */
export type StepHostMessage =
  | {
      readonly type: "step";
      readonly data: StepView;
    }
  | {
      readonly type: "narration";
      readonly data: NarrationView;
    }
  | {
      readonly type: "narrationFailed";
      readonly data: NarrationFailedView;
    }
  | { readonly type: "focusReply" };

export type HostMessage = ChatHostMessage | StepHostMessage;
