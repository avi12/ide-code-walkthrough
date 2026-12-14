import { epochMillis } from "./types.ts";

export const HOUR = 3_600_000;
export const now = epochMillis(Date.parse("2026-11-10T12:00:00Z"));
export function ago(age: number) {
  return epochMillis(now - age);
}
