import { z } from "zod";

import type { AgentId, Effort } from "@/shared/src/agent-contract.ts";
import { brand } from "@/shared/src/brand.ts";
import type { ModelId, SessionId } from "@/shared/src/model.ts";

/** Milliseconds since the Unix epoch. */
export const epochMillisSchema = z.number().brand<"EpochMillis">();
export type EpochMillis = z.infer<typeof epochMillisSchema>;
export function epochMillis(value: number) {
  return brand<EpochMillis>(value);
}

/** The named pipe (Windows) or socket path (elsewhere) PADE's IDE bridge listens on. */
export const padeEndpointSchema = z
  .string()
  .refine(value => value.trim() !== "")
  .brand<"PadeEndpoint">();
export type PadeEndpoint = z.infer<typeof padeEndpointSchema>;
export function padeEndpoint(value: string) {
  return brand<PadeEndpoint>(value);
}

/** PADE's id for the terminal session (not the agent's conversation id). */
export const padeSessionIdSchema = z
  .string()
  .refine(value => value.trim() !== "")
  .brand<"PadeSessionId">();
export type PadeSessionId = z.infer<typeof padeSessionIdSchema>;
export function padeSessionId(value: string) {
  return brand<PadeSessionId>(value);
}

const INSPECT = Symbol.for("nodejs.util.inspect.custom");
const REDACTED = "PadeToken(***)";

/** The secret PADE hands the editor so only it can type into the session. Prints and serializes as `PadeToken(***)`. */
export class PadeToken {
  readonly #value: string;

  constructor(value: string) {
    this.#value = value;
  }

  reveal() {
    return this.#value;
  }

  toString() {
    return REDACTED;
  }

  toJSON() {
    return REDACTED;
  }

  [INSPECT]() {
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

/** What the PADE session answers with right now, as far as PADE recorded it. */
export interface ActiveModel {
  readonly model: ModelId | undefined;
  readonly effort: Effort | undefined;
}

/** What the editor takes over from the PADE session it was opened from. */
export interface InheritedChoice extends ActiveModel {
  readonly agent: AgentId;
}

export const PadeLinkKind = {
  BRIDGE: "bridge",
  RESUME: "resume"
} as const;

export interface BridgeLink {
  /** PADE exposes its IDE bridge: the reply is typed into the live agent terminal. */
  readonly kind: typeof PadeLinkKind.BRIDGE;
  readonly endpoint: PadeEndpoint;
  readonly token: PadeToken;
  readonly padeSessionId: PadeSessionId;
  readonly agent: AgentId | undefined;
  readonly active?: ActiveModel;
}

export interface ResumeLink {
  /** No bridge, but the conversation is known: the reply resumes it headlessly. */
  readonly kind: typeof PadeLinkKind.RESUME;
  readonly conversationId: SessionId;
  readonly agent: AgentId;
  readonly active?: ActiveModel;
}

/** How a reply reaches the PADE session the editor was opened from. */
export type PadeLink = BridgeLink | ResumeLink;

export const PadeReplyOutcomeKind = {
  DELIVERED: "delivered",
  SESSION_GONE: "sessionGone",
  FAILED: "failed"
} as const;

export type PadeReplyOutcome =
  | { readonly kind: typeof PadeReplyOutcomeKind.DELIVERED }
  /** PADE closed the session or the app; the extension falls back to its own chat. */
  | { readonly kind: typeof PadeReplyOutcomeKind.SESSION_GONE }
  | {
      readonly kind: typeof PadeReplyOutcomeKind.FAILED;
      readonly message: string;
    };

/** One PADE agent conversation known to belong to the project, ready to resume. */
export interface PadeSessionRecord {
  readonly conversationId: SessionId;
  readonly agent: AgentId;
  readonly lastActive: EpochMillis;
  readonly active?: ActiveModel;
}

/** A discovery file for this project, with whether the PADE process that wrote it still runs. */
export interface BridgeCandidate {
  readonly file: PadeBridgeFile;
  readonly isWriterAlive: boolean;
}

/** What says this editor process itself was started by PADE (it says nothing about which project). */
export const LaunchEvidence = {
  AGENT_TERMINAL_ENVIRONMENT: "agentTerminalEnvironment",
  PADE_APP_ENVIRONMENT: "padeAppEnvironment",
  PADE_ANCESTOR: "padeAncestor"
} as const;

export type LaunchEvidence = (typeof LaunchEvidence)[keyof typeof LaunchEvidence];

/** Everything detection looked at, already narrowed to the project. */
export interface DetectionFacts {
  readonly bridges: readonly BridgeCandidate[];
  readonly conversationFromEnvironment: SessionId | undefined;
  readonly launchEvidence: ReadonlySet<LaunchEvidence>;
  readonly records: readonly PadeSessionRecord[];
  readonly now: EpochMillis;
}

/** The roots the agents keep their transcripts under, as the running user has them. */
export interface AgentStores {
  readonly claudeProjects: string;
  readonly codexSessions: string;
  readonly isCaseInsensitive: boolean;
}
