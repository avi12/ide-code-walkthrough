import type { Brand } from "@/shared/src/brand.ts";

/** An agent's id (`claude`, `codex`...), or {@link AUTO_AGENT_ID} for "pick one for me". */
export type AgentId = Brand<string, "AgentId">;
/** A reasoning-effort level (`low`..`max`), or {@link DEFAULT_EFFORT_ID} for the agent's own default. */
export type EffortId = Brand<string, "EffortId">;
/** Names the step on screen; echoed back by the page so late narration for an earlier step can be dropped. */
export type StepKey = Brand<string, "StepKey">;
/** A common area (`frontend`...) whose id picks the chip colour, or {@link OWN_AREA_ID} for a project's own. */
export type AreaId = Brand<string, "AreaId">;
export type EpochMilliseconds = Brand<number, "EpochMilliseconds">;
export type Milliseconds = Brand<number, "Milliseconds">;

export const AUTO_AGENT_ID = "auto" as AgentId;
export const DEFAULT_EFFORT_ID = "" as EffortId;
export const OWN_AREA_ID = "" as AreaId;

export const agentId = (value: string): AgentId => value as AgentId;
export const effortId = (value: string): EffortId => value as EffortId;
export const stepKey = (value: string): StepKey => value as StepKey;
export const areaId = (value: string): AreaId => value as AreaId;
export const epochMilliseconds = (value: number): EpochMilliseconds => value as EpochMilliseconds;
export const milliseconds = (value: number): Milliseconds => value as Milliseconds;
