import type { LineRange } from "@/shared/src/model.ts";

import type { ToolCall, ToolResult } from "./tool-protocol.ts";
import {
  OPEN_END_LINE,
  readToolRequest,
  ToolCallKind,
  toolPreamble,
  ToolRequestKind,
  TOOLS_BLOCK_TAG
} from "./tool-protocol.ts";

export const LoopStepKind = {
  EXPLORE: "explore",
  ANSWER: "answer",
  OUT_OF_ROUNDS: "out-of-rounds"
} as const;

/** What the loop does with a reply: run the tools it called, or end with its answer. */
type LoopStep =
  | {
      readonly kind: typeof LoopStepKind.EXPLORE;
      readonly calls: readonly ToolCall[];
      readonly rejected: readonly string[];
      readonly prose: string;
    }
  | {
      readonly kind: typeof LoopStepKind.ANSWER;
      readonly text: string;
    }
  /** The model still called tools on its last reply. */
  | { readonly kind: typeof LoopStepKind.OUT_OF_ROUNDS };

export type ExploreStep = Extract<LoopStep, { readonly kind: typeof LoopStepKind.EXPLORE }>;

const MAX_PROMPT_LENGTH = 60_000;

const SEPARATOR = "\n\n";
const EXPLORATION_HEADER = "# What you have explored so far (results of your earlier tool calls)";
const LAST_ROUND =
  "This is your last reply: the tools are no longer available. Answer now in the format above, " +
  `with no \`${TOOLS_BLOCK_TAG}\` block.`;

interface Round {
  readonly request: string;
  readonly results: string;
}

function lineLabel(lines: LineRange) {
  return lines.end === OPEN_END_LINE ? ` from line ${lines.start}` : ` lines ${lines.start}-${lines.end}`;
}

function label(call: ToolCall) {
  switch (call.kind) {
    case ToolCallKind.LIST:
      return `list ${call.directory ?? "."}`;
    case ToolCallKind.READ:
      return `read ${call.path}${call.lines === undefined ? "" : lineLabel(call.lines)}`;
    case ToolCallKind.SEARCH:
      return `grep ${call.pattern}${call.glob === undefined ? "" : ` in ${call.glob}`}`;
  }
}

/**
 * The read-only tool loop for a chat model that only sees text, as a state machine: `prompt` is the next message,
 * `read` classifies the reply, `record` adds the tool results. Every message is self-contained (the task, then all
 * exploration so far), so it works with any chat service; when the whole would pass `maxPromptLength`, the oldest
 * results are left out first.
 */
export function createToolLoop({
  task,
  maxRounds,
  maxPromptLength = MAX_PROMPT_LENGTH
}: {
  task: string;
  /** Two or more: one to explore, and one to answer. */
  maxRounds: number;
  maxPromptLength?: number;
}) {
  const rounds: Round[] = [];

  function round() {
    return rounds.length + 1;
  }
  function isLastRound() {
    return round() >= maxRounds;
  }

  return {
    /** 1-based number of the message `prompt` builds. */
    get round() {
      return round();
    },
    prompt() {
      const head = [toolPreamble(maxRounds), task];
      const tail = isLastRound() ? [LAST_ROUND] : [];
      const fixedLength = [...head, ...tail].reduce((sum, part) => sum + part.length + SEPARATOR.length, 0);
      const shown = exploration({
        rounds,
        room: maxPromptLength - fixedLength
      });
      return [...head, ...(shown === undefined ? [] : [shown]), ...tail].join(SEPARATOR);
    },
    read(reply: string) {
      const request = readToolRequest(reply);
      if (request.kind === ToolRequestKind.ANSWER) {
        return {
          kind: LoopStepKind.ANSWER,
          text: request.text
        } satisfies LoopStep;
      }

      if (isLastRound()) {
        return { kind: LoopStepKind.OUT_OF_ROUNDS } satisfies LoopStep;
      }

      const isEmpty = request.calls.length === 0 && request.rejected.length === 0;
      return (
        isEmpty
          ? {
              kind: LoopStepKind.ANSWER,
              text: request.prose
            }
          : {
              ...request,
              kind: LoopStepKind.EXPLORE
            }
      ) satisfies LoopStep;
    },
    record({ step, results }: { step: ExploreStep; results: readonly ToolResult[] }) {
      rounds.push(
        recordedRound({
          step,
          results
        })
      );
    }
  };
}

/** One tool loop's state and moves. */
export type ToolLoop = ReturnType<typeof createToolLoop>;

/** A round as the prompt shows it: what was asked and what came back. */
function recordedRound({ step, results }: { step: ExploreStep; results: readonly ToolResult[] }) {
  const calls = results.map(result => `### ${label(result.call)}\n\`\`\`text\n${result.text}\n\`\`\``).join(SEPARATOR);
  const rejected = step.rejected.map(entry => `- Not a valid call: ${entry}`).join("\n");
  return {
    request: [...results.map(result => label(result.call)), ...step.rejected].join(", "),
    results: [calls, rejected].filter(part => part !== "").join(SEPARATOR)
  } satisfies Round;
}

/** The newest rounds in full, older ones by their calls only, so the prompt fits `room`. */
function exploration({ rounds, room }: { rounds: readonly Round[]; room: number }) {
  if (rounds.length === 0) {
    return undefined;
  }

  const sections = rounds.map((round, index) => `## Round ${index + 1}: ${round.request}\n${round.results}`);
  function total() {
    return sections.reduce((sum, section) => sum + section.length + SEPARATOR.length, 0) + EXPLORATION_HEADER.length;
  }
  for (const [index, round] of rounds.entries()) {
    if (total() > room) {
      sections[index] = `## Round ${index + 1}: ${round.request}\n(Results left out to save space.)`;
    }
  }
  return EXPLORATION_HEADER + SEPARATOR + sections.join(SEPARATOR);
}
