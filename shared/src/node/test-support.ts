import { readFileSync } from "node:fs";

import type { AgentEvent } from "@/shared/src/agent-contract.ts";
import type { ProcessEnd } from "@/shared/src/agent/run/run-transcript.ts";
import { createRunTranscript } from "@/shared/src/agent/run/run-transcript.ts";

import type { StreamParser } from "./stream-parsers/stream-parser.ts";
import { createToolActivity } from "./stream-parsers/tool-activity.ts";

/** The folder the smoke runs were captured in. */
export const SMOKE_ROOT = String.raw`C:\Users\me\AppData\Local\Temp\claude\2d6b48979e057f6f\c71f16c2-a999-45a6-8b22-48e0ca0379a2\scratchpad\smoke\proj`;

export function fixtureLines(name: string) {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter(line => line.length > 0);
}

/** Replays captured CLI output through a parser and a transcript, the way a real run does. */
export function replay({
  parser,
  lines,
  end = {
    kind: "exited",
    code: 0,
    stderrTail: ""
  }
}: {
  parser: StreamParser;
  lines: readonly string[];
  end?: ProcessEnd;
}) {
  const transcript = createRunTranscript();
  const events = lines.flatMap(line => parser.parse(line).flatMap(signal => transcript.accept(signal)));
  return [...events, ...transcript.end(end)] satisfies readonly AgentEvent[];
}

export function smokeActivity() {
  return createToolActivity(SMOKE_ROOT);
}
