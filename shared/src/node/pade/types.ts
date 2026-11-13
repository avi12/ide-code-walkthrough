import type { AgentId } from "@/shared/src/agent-contract.ts";
import type { Brand } from "@/shared/src/brand.ts";
import type { SessionId } from "@/shared/src/model.ts";

/** Milliseconds since the Unix epoch. */
export type EpochMillis = Brand<number, "EpochMillis">;
export const epochMillis = (value: number): EpochMillis => value as EpochMillis;

/** The named pipe (Windows) or socket path (elsewhere) PADE's IDE bridge listens on. */
export type PadeEndpoint = Brand<string, "PadeEndpoint">;
export const padeEndpoint = (value: string): PadeEndpoint => value as PadeEndpoint;

/** PADE's id for the terminal session (not the agent's conversation id). */
export type PadeSessionId = Brand<string, "PadeSessionId">;
export const padeSessionId = (value: string): PadeSessionId => value as PadeSessionId;

const INSPECT = Symbol.for("nodejs.util.inspect.custom");
const REDACTED = "PadeToken(***)";

/** The secret PADE hands the editor so only it can type into the session. Prints and serializes as `PadeToken(***)`. */
export class PadeToken {
  readonly #value: string;

  constructor(value: string) {
    this.#value = value;
  }

  reveal(): string {
    return this.#value;
  }

  toString(): string {
    return REDACTED;
  }

  toJSON(): string {
    return REDACTED;
  }

  [INSPECT](): string {
    return REDACTED;
  }
}

/** The discovery file PADE writes per project while it offers the IDE bridge. */
export interface PadeBridgeFile {
  readonly projectRoot: string;
  readonly endpoint: PadeEndpoint;
  readonly token: PadeToken;
  readonly processId: number;
  readonly session: PadeSessionId;
  readonly agent: AgentId | undefined;
  readonly conversationId: SessionId | undefined;
  readonly updatedAt: EpochMillis;
}

export interface BridgeLink {
  /** PADE exposes its IDE bridge: the reply is typed into the live agent terminal. */
  readonly kind: "bridge";
  readonly endpoint: PadeEndpoint;
  readonly token: PadeToken;
  readonly padeSessionId: PadeSessionId;
  readonly agent: AgentId | undefined;
}

export interface ResumeLink {
  /** No bridge, but the conversation is known: the reply resumes it headlessly. */
  readonly kind: "resume";
  readonly conversationId: SessionId;
  readonly agent: AgentId;
}

/** How a reply reaches the PADE session the editor was opened from. */
export type PadeLink = BridgeLink | ResumeLink;

export type PadeReplyOutcome =
  | { readonly kind: "delivered" }
  /** PADE closed the session or the app; the extension falls back to its own chat. */
  | { readonly kind: "sessionGone" }
  | {
      readonly kind: "failed";
      readonly message: string;
    };

/** One PADE agent conversation known to belong to the project, ready to resume. */
export interface PadeSessionRecord {
  readonly conversationId: SessionId;
  readonly agent: AgentId;
  readonly lastActive: EpochMillis;
}

/** A discovery file for this project, with whether the PADE process that wrote it still runs. */
export interface BridgeCandidate {
  readonly file: PadeBridgeFile;
  readonly isWriterAlive: boolean;
}

/** What says this editor process itself was started by PADE (it says nothing about which project). */
export type LaunchEvidence =
  /** Inherited `PADE_CONVERSATION_ID`: started from inside a PADE agent terminal. */
  | "agentTerminalEnvironment"
  /** Inherited PADE's own `WEBVIEW2_USER_DATA_FOLDER`: PADE's "open in editor" started it. */
  | "padeAppEnvironment"
  /** A PADE executable is among the editor's live ancestor processes. */
  | "padeAncestor";

/** Everything detection looked at, already narrowed to the project. */
export interface DetectionFacts {
  readonly bridges: readonly BridgeCandidate[];
  readonly conversationFromEnvironment: SessionId | undefined;
  readonly launchEvidence: ReadonlySet<LaunchEvidence>;
  readonly isPadeRunning: boolean;
  readonly records: readonly PadeSessionRecord[];
  readonly now: EpochMillis;
}

/** The roots the agents keep their transcripts under, as the running user has them. */
export interface AgentStores {
  readonly claudeProjects: string;
  readonly codexSessions: string;
  readonly isCaseInsensitive: boolean;
}
