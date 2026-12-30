// The one list of message names, and the `ProtocolMap`s in the pattern of `@webext-core/messaging`: from a name to what it
// carries, as the zod schemas of `schemas.ts` say. The wire is the flat `{ type, ...fields }` of a page's message to the host
// and the `{ type, data }` of the host's to a page (the C# side depends on both).
import type { z } from "zod";

import type { HOST_SCHEMAS, PAGE_SCHEMAS } from "@/shared/src/protocol/schema/schemas.ts";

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
  /** The step card got the focus: PADE may have opened or closed its session meanwhile. */
  REFRESH_PADE: "refreshPade",
  SET_MODEL: "setModel",
  SET_EFFORT: "setEffort",
  /** The model list's "Add agent…" row; sent only where the view offers it. */
  ADD_AGENT: "addAgent",
  /** The model list's "Manage models…" row; sent only where the view offers it. */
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
  // Play, pause or stop the clip the host holds; ignored when that is another clip
  CLIP_PLAY: "clipPlay",
  CLIP_PAUSE: "clipPause",
  CLIP_STOP: "clipStop",
  CLIP_SEEK: "clipSeek",
  /** How tall the step card is with nothing scrolled, in CSS pixels, for a host that gives it a fixed height. */
  CARD_HEIGHT: "cardHeight",
  // Host to page
  STATE: "state",
  ANSWER_NARRATION: "answerNarration",
  ANSWER_NARRATION_FAILED: "answerNarrationFailed",
  FOCUS_PROMPT: "focusPrompt",
  /** Puts what voice typing heard in the prompt, where the cursor is. */
  INSERT_PROMPT: "insertPrompt",
  /** Where voice typing is: sent when it changes and about ten times a second while it listens. */
  VOICE_TYPING: "voiceTyping",
  /** How the clip the host plays is going; sent when it changes and about ten times a second while it plays. */
  CLIP_STATE: "clipState",
  STEP: "step",
  NARRATION: "narration",
  NARRATION_FAILED: "narrationFailed",
  FOCUS_REPLY: "focusReply"
} as const;

type PayloadsOf<Schemas extends Readonly<Record<string, z.ZodType>>> = {
  readonly [Name in keyof Schemas]: Readonly<z.infer<Schemas[Name]>>;
};

/** Page to host. */
export type WalkthroughProtocolMap = PayloadsOf<typeof PAGE_SCHEMAS>;

/** Host to page: the chat's and the step card's messages together. */
export type HostProtocolMap = PayloadsOf<typeof HOST_SCHEMAS>;

/** A page's message to the host as it is on the wire: `{ type }` when it carries nothing. */
export type WebviewMessage = {
  [Name in keyof WalkthroughProtocolMap]: WalkthroughProtocolMap[Name] extends undefined
    ? { readonly type: Name }
    : { readonly type: Name } & WalkthroughProtocolMap[Name];
}[keyof WalkthroughProtocolMap];

/** The host's messages to a page as they are on the wire: `{ type }` for one that carries nothing. */
type HostMessages = {
  [Name in keyof HostProtocolMap]: HostProtocolMap[Name] extends undefined
    ? { readonly type: Name }
    : {
        readonly type: Name;
        readonly data: HostProtocolMap[Name];
      };
};

/** Host to the chat webview. */
export type ChatHostMessage = HostMessages[
  | typeof WalkthroughMessage.STATE
  | typeof WalkthroughMessage.ANSWER_NARRATION
  | typeof WalkthroughMessage.ANSWER_NARRATION_FAILED
  | typeof WalkthroughMessage.FOCUS_PROMPT
  | typeof WalkthroughMessage.INSERT_PROMPT
  | typeof WalkthroughMessage.VOICE_TYPING
  | typeof WalkthroughMessage.CLIP_STATE];

/** Host to the step webview. */
export type StepHostMessage = HostMessages[
  | typeof WalkthroughMessage.STEP
  | typeof WalkthroughMessage.NARRATION
  | typeof WalkthroughMessage.NARRATION_FAILED
  | typeof WalkthroughMessage.CLIP_STATE
  | typeof WalkthroughMessage.FOCUS_REPLY];

export type HostMessage = ChatHostMessage | StepHostMessage;
