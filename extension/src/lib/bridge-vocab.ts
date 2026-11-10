export const GLIC_URL = "https://gemini.google.com/glic";

/** What the bridge sees of Gemini Live in the page. */
export const GlicState = {
  IDLE: "idle",
  LISTENING: "listening",
  RESUMING: "resuming"
} as const;
export type GlicState = (typeof GlicState)[keyof typeof GlicState];

/** Why the page could not run Live. */
export const BridgeFailure = {
  SIGNED_OUT: "signed-out",
  UNAVAILABLE: "unavailable",
  LIVE_BROKE: "live-broke",
  PAGE_DID_NOT_START: "page-did-not-start",
  LIVE_DID_NOT_START: "live-did-not-start"
} as const;
export type BridgeFailure = (typeof BridgeFailure)[keyof typeof BridgeFailure];

/** The worker's calls into the page. */
export const GlicCommand = {
  START_LIVE: "glicStartLive",
  BEGIN_TEXT: "glicBeginText",
  SUBMIT: "glicSubmit"
} as const;
export type GlicCommand = (typeof GlicCommand)[keyof typeof GlicCommand];

export interface GlicCommandMap {
  [GlicCommand.START_LIVE](): boolean;
  [GlicCommand.BEGIN_TEXT](): boolean;
  [GlicCommand.SUBMIT](): boolean;
}

/** The page's reports to the worker. */
export const GlicReport = {
  BOOTED: "glicBooted",
  READY: "glicReady",
  STATE: "glicState",
  FAILED: "glicFailed",
  CAPTION: "glicCaption"
} as const;

/** One line of Live's captions as the bridge read it from the page. */
export interface CaptionLine {
  line: string;
  speaker: CaptionSpeaker;
  text: string;
  isFinal: boolean;
}

export const CaptionSpeaker = {
  USER: "user",
  GEMINI: "gemini"
} as const;
export type CaptionSpeaker = (typeof CaptionSpeaker)[keyof typeof CaptionSpeaker];

export interface GlicReportMap {
  [GlicReport.BOOTED](): void;
  [GlicReport.READY](): void;
  [GlicReport.STATE](data: GlicState): void;
  [GlicReport.FAILED](data: BridgeFailure): void;
  [GlicReport.CAPTION](data: CaptionLine): void;
}

/** What the shared tab is called in Gemini, and the address it claims. */
export interface Activation {
  title: string;
  url: string;
}
