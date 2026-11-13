import { type Brand, brand } from "@/shared/src/brand.ts";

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

export const AUTO_AGENT_ID = brand<AgentId>("auto");
export const DEFAULT_EFFORT_ID = brand<EffortId>("");
export const OWN_AREA_ID = brand<AreaId>("");

export function agentId(value: string) {
  return brand<AgentId>(value);
}
export function effortId(value: string) {
  return brand<EffortId>(value);
}
export function stepKey(value: string) {
  return brand<StepKey>(value);
}
export function areaId(value: string) {
  return brand<AreaId>(value);
}
export function epochMilliseconds(value: number) {
  return brand<EpochMilliseconds>(value);
}
export function milliseconds(value: number) {
  return brand<Milliseconds>(value);
}
