import type { StreamSignal } from "@/shared/src/agent/run/run-transcript.ts";

/** Reads one line of a CLI's stdout. Implementations keep only the state their format needs. */
export interface StreamParser {
  parse(line: string): readonly StreamSignal[];
}
