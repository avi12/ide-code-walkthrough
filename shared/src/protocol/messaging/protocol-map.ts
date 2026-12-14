// The one list of message names and what each carries, as `ProtocolMap`s of `@webext-core/messaging`: a map from name to
// a function signature whose first parameter is the payload. The wire is the flat `{ type, ...fields }` of a page's
// message to the host and the `{ type, data }` of the host's to a page (the C# side depends on both).
import type { GetDataType } from "@webext-core/messaging";

import type {
  AutoRegenerateFields,
  CardHeightFields,
  ClipFields,
  ClipSeekFields,
  GoToFields,
  NarrationFocusFields,
  OpenDiagramFields,
  OpenLinkFields,
  RecentFields,
  ReloadFromFields,
  SetEffortFields,
  SetModelFields,
  TextFields,
  TurnFields
} from "@/shared/src/protocol/schema/fields.ts";

import type { ClipStateView } from "./clips.ts";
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
} from "./views.ts";

/** Every message name that crosses a page boundary, in both directions; each value is the exact `type` on the wire. */
export const WalkthroughMessage = {
  // Page to host
  READY: "ready",
  ASK: "ask",
  STEP_REPLY: "stepReply",
  GO_TO: "goTo",
  RELOAD_FROM: "reloadFrom",
  REQUEST_CHANGE: "requestChange",
  SET_AUTO_REGENERATE: "setAutoRegenerate",
  REFRESH_PADE: "refreshPade",
  SET_MODEL: "setModel",
  SET_EFFORT: "setEffort",
  ADD_AGENT: "addAgent",
  MANAGE_MODELS: "manageModels",
  OPEN_RECENT: "openRecent",
  DELETE_RECENT: "deleteRecent",
  CLEAR_RECENTS: "clearRecents",
  NARRATION_FOCUS: "narrationFocus",
  OPEN_LINK: "openLink",
  OPEN_DIAGRAM: "openDiagram",
  NEXT: "next",
  PREVIOUS: "previous",
  CANCEL: "cancel",
  RESET: "reset",
  MIC: "mic",
  NARRATE: "narrate",
  TOGGLE_EDITOR: "toggleEditor",
  NARRATE_ANSWER: "narrateAnswer",
  CLIP_PLAY: "clipPlay",
  CLIP_PAUSE: "clipPause",
  CLIP_STOP: "clipStop",
  CLIP_SEEK: "clipSeek",
  CARD_HEIGHT: "cardHeight",
  // Host to page
  STATE: "state",
  ANSWER_NARRATION: "answerNarration",
  ANSWER_NARRATION_FAILED: "answerNarrationFailed",
  FOCUS_PROMPT: "focusPrompt",
  INSERT_PROMPT: "insertPrompt",
  VOICE_TYPING: "voiceTyping",
  CLIP_STATE: "clipState",
  STEP: "step",
  NARRATION: "narration",
  NARRATION_FAILED: "narrationFailed",
  FOCUS_REPLY: "focusReply"
} as const;

export type WalkthroughMessageName = (typeof WalkthroughMessage)[keyof typeof WalkthroughMessage];

export type { GetDataType };

/** Page to host. Mirrors the Kotlin `PageMessage` (minus the JCEF-only tooltip, cursor and height) plus `ready`. */
export interface WalkthroughProtocolMap {
  [WalkthroughMessage.READY](): void;
  [WalkthroughMessage.ASK](data: TextFields): void;
  [WalkthroughMessage.STEP_REPLY](data: TextFields): void;
  [WalkthroughMessage.GO_TO](data: GoToFields): void;
  [WalkthroughMessage.RELOAD_FROM](data: ReloadFromFields): void;
  [WalkthroughMessage.REQUEST_CHANGE](data: TextFields): void;
  [WalkthroughMessage.SET_AUTO_REGENERATE](data: AutoRegenerateFields): void;
  /** The step card got the focus: PADE may have opened or closed its session meanwhile. */
  [WalkthroughMessage.REFRESH_PADE](): void;
  [WalkthroughMessage.SET_MODEL](data: SetModelFields): void;
  [WalkthroughMessage.SET_EFFORT](data: SetEffortFields): void;
  /** The model list's "Add agent…" row; sent only where the view offers it. */
  [WalkthroughMessage.ADD_AGENT](): void;
  /** The model list's "Manage models…" row; sent only where the view offers it. */
  [WalkthroughMessage.MANAGE_MODELS](): void;
  [WalkthroughMessage.OPEN_RECENT](data: RecentFields): void;
  [WalkthroughMessage.DELETE_RECENT](data: RecentFields): void;
  [WalkthroughMessage.CLEAR_RECENTS](): void;
  [WalkthroughMessage.NARRATION_FOCUS](data: NarrationFocusFields): void;
  [WalkthroughMessage.OPEN_LINK](data: OpenLinkFields): void;
  [WalkthroughMessage.OPEN_DIAGRAM](data: OpenDiagramFields): void;
  [WalkthroughMessage.NEXT](): void;
  [WalkthroughMessage.PREVIOUS](): void;
  [WalkthroughMessage.CANCEL](): void;
  [WalkthroughMessage.RESET](): void;
  [WalkthroughMessage.MIC](): void;
  [WalkthroughMessage.NARRATE](): void;
  [WalkthroughMessage.TOGGLE_EDITOR](): void;
  [WalkthroughMessage.NARRATE_ANSWER](data: TurnFields): void;
  /** Play, pause or stop the clip the host holds; ignored when that is another clip. */
  [WalkthroughMessage.CLIP_PLAY](data: ClipFields): void;
  [WalkthroughMessage.CLIP_PAUSE](data: ClipFields): void;
  [WalkthroughMessage.CLIP_STOP](data: ClipFields): void;
  [WalkthroughMessage.CLIP_SEEK](data: ClipSeekFields): void;
  /** How tall the step card is with nothing scrolled, in CSS pixels, for a host that gives it a fixed height. */
  [WalkthroughMessage.CARD_HEIGHT](data: CardHeightFields): void;
}

/** Host to page: the chat's and the step card's messages together. */
export interface HostProtocolMap {
  [WalkthroughMessage.STATE](data: ChatView): void;
  [WalkthroughMessage.ANSWER_NARRATION](data: AnswerNarrationView): void;
  [WalkthroughMessage.ANSWER_NARRATION_FAILED](data: AnswerNarrationFailedView): void;
  [WalkthroughMessage.FOCUS_PROMPT](data: FocusPromptView): void;
  /** Puts what voice typing heard in the prompt, where the cursor is. */
  [WalkthroughMessage.INSERT_PROMPT](data: InsertPromptView): void;
  /** Where voice typing is: sent when it changes and about ten times a second while it listens. */
  [WalkthroughMessage.VOICE_TYPING](data: VoiceTypingView): void;
  /** How the clip the host plays is going; sent when it changes and about ten times a second while it plays. */
  [WalkthroughMessage.CLIP_STATE](data: ClipStateView): void;
  [WalkthroughMessage.STEP](data: StepView): void;
  [WalkthroughMessage.NARRATION](data: NarrationView): void;
  [WalkthroughMessage.NARRATION_FAILED](data: NarrationFailedView): void;
  [WalkthroughMessage.FOCUS_REPLY](): void;
}

/** What the chat page receives. */
export type ChatHostMap = Pick<
  HostProtocolMap,
  | typeof WalkthroughMessage.STATE
  | typeof WalkthroughMessage.ANSWER_NARRATION
  | typeof WalkthroughMessage.ANSWER_NARRATION_FAILED
  | typeof WalkthroughMessage.FOCUS_PROMPT
  | typeof WalkthroughMessage.INSERT_PROMPT
  | typeof WalkthroughMessage.VOICE_TYPING
  | typeof WalkthroughMessage.CLIP_STATE
>;

/** What the step card receives. */
export type StepHostMap = Pick<
  HostProtocolMap,
  | typeof WalkthroughMessage.STEP
  | typeof WalkthroughMessage.NARRATION
  | typeof WalkthroughMessage.NARRATION_FAILED
  | typeof WalkthroughMessage.CLIP_STATE
  | typeof WalkthroughMessage.FOCUS_REPLY
>;

/** `{ type }` for a message that carries nothing, `{ type, ...fields }` for one that does. */
export type FlatMessage<Name extends WalkthroughMessageName, Data> = [Data] extends [undefined]
  ? { readonly type: Name }
  : { readonly type: Name } & Readonly<Data>;

/** The messages the host sends as `{ type, ...fields }` rather than `{ type, data }`. */
export const FLAT_HOST_MESSAGES = [WalkthroughMessage.FOCUS_REPLY] as const;

export type FlatHostName = (typeof FLAT_HOST_MESSAGES)[number];

/** One message of a page-to-host map as it is on the wire. */
export type PageWire<Name extends keyof WalkthroughProtocolMap> = FlatMessage<
  Name,
  GetDataType<WalkthroughProtocolMap[Name]>
>;

/** One message of the host-to-page map as it is on the wire. */
export type HostWire<Name extends keyof HostProtocolMap> = Name extends FlatHostName
  ? FlatMessage<Name, GetDataType<HostProtocolMap[Name]>>
  : {
      readonly type: Name;
      readonly data: GetDataType<HostProtocolMap[Name]>;
    };

/** Every message of a subset of the host-to-page map as it is on the wire. */
export type HostWireOf<Map extends Partial<HostProtocolMap>> = {
  [Name in keyof Map & keyof HostProtocolMap]: HostWire<Name>;
}[keyof Map & keyof HostProtocolMap];
