// The localhost endpoint the Chrome extension talks to. The extension's half is `intellij/extension/src/lib/plugin-api.ts`;
// the paths, field names and values here must match it (and the `bridge-*.schema.json` files).
import type { BridgePort, BridgeToken, CaptionLineId, PairingCode, RunId } from "./ids.ts";

export const BRIDGE_HOST = "127.0.0.1";
const PREFIX = "/code-walkthrough";

export const BridgePath = {
  PAIR_PAGE: `${PREFIX}/pair`,
  PAIR: `${PREFIX}/api/pair`,
  SESSION: `${PREFIX}/api/session`,
  VIEW: `${PREFIX}/api/view`,
  FRAME: `${PREFIX}/api/frame`,
  CLIP: `${PREFIX}/api/clip`,
  REPORT: `${PREFIX}/api/report`
} as const;

export const CODE_PARAMETER = "code";

/** Set by the extension's pairing content script on the page's `<html>`; must match `INSTALLED_ATTRIBUTE` in plugin-api.ts. */
export const INSTALLED_ATTRIBUTE = "data-code-walkthrough-extension";
export const IMAGE_WIDTH_HEADER = "X-Image-Width";
export const IMAGE_HEIGHT_HEADER = "X-Image-Height";

export const MAX_BODY_BYTES = 64 * 1024;

export const pairPageUrl = (port: BridgePort, code: PairingCode): string =>
  `http://${BRIDGE_HOST}:${port}${BridgePath.PAIR_PAGE}?${CODE_PARAMETER}=${code}`;

/** What a spoken nudge is about. */
export const CLIP_EVENTS = ["walkthrough", "answer"] as const;
export type ClipEvent = (typeof CLIP_EVENTS)[number];
export const clipEventOf = (id: string | undefined): ClipEvent | undefined => CLIP_EVENTS.find((event) => event === id);

/** The session as the extension's worker reports it. */
export const LIVE_STATES = ["opening", "briefing", "live", "paused", "reconnecting", "failed"] as const;
export type LiveState = (typeof LIVE_STATES)[number];
export const liveStateOf = (id: string | undefined): LiveState | undefined => LIVE_STATES.find((state) => state === id);

/** Who spoke, as the extension names them on the wire. */
export const SPEAKERS = ["user", "gemini"] as const;
export type WireSpeaker = (typeof SPEAKERS)[number];
export const speakerOf = (id: string | undefined): WireSpeaker | undefined => SPEAKERS.find((speaker) => speaker === id);

export type BridgeReport =
  | { readonly kind: "state"; readonly state: LiveState; readonly detail: string }
  | {
      readonly kind: "caption";
      readonly line: CaptionLineId;
      readonly speaker: WireSpeaker;
      readonly text: string;
      readonly isFinal: boolean;
    }
  | { readonly kind: "closed" };

export type CaptionReport = Extract<BridgeReport, { kind: "caption" }>;

/** A spoken nudge to play, numbered so the extension plays each one once. */
export interface Announcement {
  readonly id: number;
  readonly event: ClipEvent;
}

/** The plugin's side of the session, polled by the extension about once a second. */
export interface SessionState {
  readonly isWanted: boolean;
  readonly viewId: string;
  readonly title: string;
  readonly announcement: Announcement | undefined;
}

export interface Pairing {
  readonly token: BridgeToken;
  readonly run: RunId;
  readonly title: string;
  readonly brief: string;
}

export type BlockKind = "heading" | "paragraph";

export interface ViewBlock {
  readonly kind: BlockKind;
  readonly text: string;
}

/** The IDE as Gemini reads it; `id` changes whenever any of it does, so the extension shares the tab again. */
export interface GlicView {
  readonly id: string;
  readonly title: string;
  readonly blocks: readonly ViewBlock[];
}

/** An encoded image and its size. */
export interface Picture {
  readonly bytes: Uint8Array;
  readonly mimeType: string;
  readonly width: number;
  readonly height: number;
}

/** Answers the extension's calls; the router has checked the host and the token by then. */
export interface BridgeHandler {
  /** Trades the pairing page's one-time code for the session; undefined when the code is unknown or used. */
  pair(code: string): Promise<Pairing | undefined>;
  session(run: RunId): Promise<SessionState>;
  view(): Promise<GlicView>;
  picture(): Promise<Picture | undefined>;
  /** The spoken nudge as MP3, or undefined when it could not be synthesized. */
  nudge(event: ClipEvent): Promise<Uint8Array | undefined>;
  report(run: RunId, report: BridgeReport): void;
}

export interface BridgeRequest {
  readonly method: string;
  readonly path: string;
  readonly query: ReadonlyMap<string, string>;
  readonly authorization: string | undefined;
  readonly host: string | undefined;
  readonly body: string;
}

export interface BridgeResponse {
  readonly status: number;
  readonly contentType: string | undefined;
  readonly body: Uint8Array;
  readonly headers: Readonly<Record<string, string>>;
}

export const HttpStatus = {
  OK: 200,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  PAYLOAD_TOO_LARGE: 413,
  UNAVAILABLE: 503
} as const;
