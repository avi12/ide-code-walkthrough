import { z } from "zod";

import { AgentChoiceKind } from "@/shared/src/agent-contract.ts";
import { brand } from "@/shared/src/brand.ts";

/** An agent's id (`claude`, `codex`...), or {@link AUTO_AGENT_ID} for "pick one for me". */
export const viewAgentIdSchema = z.string().brand<"AgentId">();
export type AgentId = z.infer<typeof viewAgentIdSchema>;
/** A reasoning-effort level (`low`..`max`), or {@link DEFAULT_EFFORT_ID} for the agent's own default. */
export const effortIdSchema = z.string().brand<"EffortId">();
export type EffortId = z.infer<typeof effortIdSchema>;
/** Names the step on screen; echoed back by the page so late narration for an earlier step can be dropped. */
export const stepKeySchema = z.string().min(1).brand<"StepKey">();
export type StepKey = z.infer<typeof stepKeySchema>;
/** A common area (`frontend`...) whose id picks the chip colour, or {@link OWN_AREA_ID} for a project's own. */
export const areaIdSchema = z.string().brand<"AreaId">();
export type AreaId = z.infer<typeof areaIdSchema>;
export const epochMillisecondsSchema = z.number().int().nonnegative().brand<"EpochMilliseconds">();
export type EpochMilliseconds = z.infer<typeof epochMillisecondsSchema>;
export const millisecondsSchema = z.number().int().nonnegative().brand<"Milliseconds">();
export type Milliseconds = z.infer<typeof millisecondsSchema>;

export const AUTO_AGENT_ID = brand<AgentId>(AgentChoiceKind.AUTO);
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
