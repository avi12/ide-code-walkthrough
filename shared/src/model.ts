// The walkthrough data, mirroring the Kotlin `model/` package. A bare string or number never crosses a module
// boundary where one of these types says what it is.
import type { Brand } from "./brand.ts";

export type ProjectPath = Brand<string, "ProjectPath">; // relative to the project root, forward slashes
export type ModelId = Brand<string, "ModelId">; // never blank
export type SessionId = Brand<string, "SessionId">; // an agent's own conversation id
export type ChatId = Brand<string, "ChatId">; // one chat in the history
export type TurnId = Brand<number, "TurnId">;
export type LineNumber = Brand<number, "LineNumber">; // 1-based
export type VoiceName = Brand<string, "VoiceName">; // `en-US-AriaNeural`
export type AreaName = Brand<string, "AreaName">; // "Frontend", "Content script"; max 24 chars, never blank

/** A 1-based, inclusive line range with `start <= end`. */
export interface LineRange {
  readonly start: LineNumber;
  readonly end: LineNumber;
}

export interface WalkthroughStep {
  readonly file: ProjectPath;
  readonly lines: LineRange;
  readonly title: string;
  readonly explanation: string;
  readonly mermaid: string | undefined;
  readonly narration: string;
  readonly area: AreaName | undefined;
  /** The lines lit up while each sentence of `narration` is spoken, in order; may be empty. */
  readonly focus: readonly LineRange[];
}

export interface Walkthrough {
  readonly title: string;
  readonly summary: string;
  readonly steps: readonly WalkthroughStep[];
}

export type Role = "user" | "agent";

export interface ChatTurn {
  readonly id: TurnId;
  readonly role: Role;
  readonly text: string;
  readonly walkthrough: Walkthrough | undefined;
}

export interface StepCursor {
  readonly turn: TurnId;
  readonly stepIndex: number;
}
