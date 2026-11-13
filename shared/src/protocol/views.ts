// What the host renders into the webviews, mirroring the Kotlin `ChatView` and `StepView`. Serialised as JSON.
import type { ChatId, ModelId, Role, StepCursor, TurnId } from "@/shared/src/model.ts";
import type { SubtitleSpan } from "@/shared/src/narration/sentences.ts";
import type { AgentId, AreaId, EffortId, EpochMilliseconds, Milliseconds, StepKey } from "./ids.ts";

export const REPLY_TARGETS = ["CHAT", "PADE"] as const;
export type ReplyTarget = (typeof REPLY_TARGETS)[number];

export const VOICE_STATES = ["IDLE", "CONNECTING", "LISTENING", "SPEAKING", "ERROR"] as const;
export type VoiceState = (typeof VOICE_STATES)[number];

export const SPEAKERS = ["USER", "GEMINI"] as const;
export type Speaker = (typeof SPEAKERS)[number];

/** An area as the page shows it: the id of a common one picks its colour (blank for a project's own). */
export interface AreaView {
  readonly id: AreaId;
  readonly label: string;
}

/** An agent with one of its models; `model` is blank for the agent's own default. */
export interface ModelOption {
  readonly agent: AgentId;
  readonly agentName: string;
  readonly model: ModelId | "";
}

export interface ModelView {
  readonly current: ModelOption;
  readonly options: readonly ModelOption[];
}

export interface EffortLevel {
  readonly id: EffortId;
  readonly label: string;
}

export interface EffortView {
  readonly current: EffortId;
  readonly levels: readonly EffortLevel[];
}

export interface RecentView {
  readonly id: ChatId;
  readonly title: string;
  readonly updatedAt: EpochMilliseconds;
  readonly agentName: string | null;
}

export interface CaptionView {
  readonly speaker: Speaker;
  readonly text: string;
  readonly isOpen: boolean;
}

export interface VoiceView {
  readonly isLive: boolean;
  readonly state: VoiceState;
  readonly captions: readonly CaptionView[];
  readonly error: string | null;
}

export interface StepLinkView {
  readonly title: string;
  readonly location: string;
  readonly area: AreaView | null;
}

export interface WalkthroughView {
  readonly title: string;
  readonly summary: string;
  readonly steps: readonly StepLinkView[];
}

export interface TurnView {
  readonly id: TurnId;
  readonly role: Role;
  readonly text: string;
  readonly walkthrough: WalkthroughView | null;
}

export interface ChatView {
  readonly turns: readonly TurnView[];
  readonly cursor: StepCursor | null;
  readonly stepCount: number;
  readonly currentStepTitle: string | null;
  readonly isBusy: boolean;
  readonly progress: string | null;
  readonly streamingText: string;
  readonly agentName: string | null;
  readonly model: ModelView | null;
  readonly effort: EffortView | null;
  readonly recents: readonly RecentView[];
  readonly canReplyToPade: boolean;
  readonly replyTarget: ReplyTarget;
  readonly isMicEnabled: boolean;
  readonly voice: VoiceView;
}

export interface StepView {
  readonly key: StepKey;
  readonly title: string;
  readonly explanation: string;
  readonly mermaid: string | null;
  readonly location: string;
  readonly area: AreaView | null;
  readonly index: number;
  readonly count: number;
  readonly isNarrationEnabled: boolean;
  readonly isAutoPlay: boolean;
  readonly canReplyToPade: boolean;
  readonly replyTarget: ReplyTarget;
}

export type { SubtitleSpan };

export interface NarrationView {
  readonly key: StepKey;
  readonly mimeType: string;
  /** Base64 of the audio. */
  readonly audio: string;
  readonly spans: readonly SubtitleSpan[];
  /** Start of each word in milliseconds from the start of the audio, indexed by `SubtitleSpan.word`. */
  readonly starts: readonly Milliseconds[];
}

export interface NarrationFailedView {
  readonly key: StepKey;
  readonly message: string;
}

export interface FocusPromptView {
  readonly text: string | null;
}
