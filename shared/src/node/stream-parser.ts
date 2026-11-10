import type { StreamSignal } from "../agent/run-transcript.ts";

/** Reads one line of a CLI's stdout. Implementations keep only the state their format needs. */
export interface StreamParser {
  parse(line: string): readonly StreamSignal[];
}
