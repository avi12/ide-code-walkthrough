import type { LineRange } from "@/shared/src/model.ts";

import type { ToolCall, ToolResult } from "./tool-protocol.ts";
import { OPEN_END_LINE, readToolRequest, toolPreamble, TOOLS_BLOCK_TAG } from "./tool-protocol.ts";

/** What the loop does with a reply: run the tools it called, or end with its answer. */
export type LoopStep =
  | {
      readonly kind: "explore";
      readonly calls: readonly ToolCall[];
      readonly rejected: readonly string[];
      readonly prose: string;
    }
  | {
      readonly kind: "answer";
      readonly text: string;
    }
  /** The model still called tools on its last reply. */
  | { readonly kind: "out-of-rounds" };

export type ExploreStep = Extract<LoopStep, { readonly kind: "explore" }>;

export const DEFAULT_MAX_ROUNDS = 6;
export const DEFAULT_MAX_PROMPT_LENGTH = 60_000;

const SEPARATOR = "\n\n";
const EXPLORATION_HEADER = "# What you have explored so far (results of your earlier tool calls)";
const LAST_ROUND =
  "This is your last reply: the tools are no longer available. Answer now in the format above, " +
  `with no \`${TOOLS_BLOCK_TAG}\` block.`;

interface Round {
  readonly request: string;
  readonly results: string;
}

export interface ToolLoopOptions {
  readonly task: string;
  readonly maxRounds?: number;
  readonly maxPromptLength?: number;
}

function lineLabel(lines: LineRange) {
  return lines.end === OPEN_END_LINE ? ` from line ${lines.start}` : ` lines ${lines.start}-${lines.end}`;
}

function label(call: ToolCall) {
  switch (call.kind) {
    case "list":
      return `list ${call.directory ?? "."}`;
    case "read":
      return `read ${call.path}${call.lines === undefined ? "" : lineLabel(call.lines)}`;
    case "search":
      return `grep ${call.pattern}${call.glob === undefined ? "" : ` in ${call.glob}`}`;
  }
}

/**
 * The read-only tool loop for a chat model that only sees text, as a state machine: `prompt` is the next message,
 * `read` classifies the reply, `record` adds the tool results. Every message is self-contained (the task, then all
 * exploration so far), so it works with any chat service; when the whole would pass `maxPromptLength`, the oldest
 * results are left out first.
 */
export class ToolLoop {
  private readonly task: string;
  private readonly maxRounds: number;
  private readonly maxPromptLength: number;
  private readonly rounds: Round[] = [];

  constructor(options: ToolLoopOptions) {
    this.task = options.task;
    this.maxRounds = options.maxRounds ?? DEFAULT_MAX_ROUNDS;
    this.maxPromptLength = options.maxPromptLength ?? DEFAULT_MAX_PROMPT_LENGTH;

    if (this.maxRounds < 2) {
      throw new Error("A tool loop needs a round to explore and one to answer");
    }
  }

  /** 1-based number of the message `prompt` builds. */
  get round() {
    return this.rounds.length + 1;
  }

  private get isLastRound() {
    return this.round >= this.maxRounds;
  }

  prompt() {
    const head = [toolPreamble(this.maxRounds), this.task];
    const tail = this.isLastRound ? [LAST_ROUND] : [];
    const fixedLength = [...head, ...tail].reduce((sum, part) => sum + part.length + SEPARATOR.length, 0);
    const exploration = this.exploration(this.maxPromptLength - fixedLength);
    return [...head, ...(exploration === undefined ? [] : [exploration]), ...tail].join(SEPARATOR);
  }

  read(reply: string) {
    const request = readToolRequest(reply);
    switch (request.kind) {
      case "answer":
        return {
          kind: "answer",
          text: request.text
        } satisfies LoopStep;
      case "calls": {
        if (this.isLastRound) {
          return { kind: "out-of-rounds" } satisfies LoopStep;
        }

        const isEmpty = request.calls.length === 0 && request.rejected.length === 0;
        if (isEmpty) {
          return {
            kind: "answer",
            text: request.prose
          } satisfies LoopStep;
        }

        return {
          kind: "explore",
          calls: request.calls,
          rejected: request.rejected,
          prose: request.prose
        } satisfies LoopStep;
      }
    }
  }

  record({ step, results }: { step: ExploreStep; results: readonly ToolResult[] }) {
    const calls = results
      .map(result => `### ${label(result.call)}\n\`\`\`text\n${result.text}\n\`\`\``)
      .join(SEPARATOR);
    const rejected = step.rejected.map(entry => `- Not a valid call: ${entry}`).join("\n");
    const request = [...results.map(result => label(result.call)), ...step.rejected].join(", ");
    const shown = [calls, rejected].filter(part => part !== "").join(SEPARATOR);
    this.rounds.push({
      request,
      results: shown
    });
  }

  /** The newest rounds in full, older ones by their calls only, so the prompt fits `room`. */
  private exploration(room: number) {
    if (this.rounds.length === 0) {
      return undefined;
    }

    const sections = this.rounds.map((round, index) => `## Round ${index + 1}: ${round.request}\n${round.results}`);
    function total() {
      return sections.reduce((sum, section) => sum + section.length + SEPARATOR.length, 0) + EXPLORATION_HEADER.length;
    }
    for (const [index, round] of this.rounds.entries()) {
      if (total() > room) {
        sections[index] = `## Round ${index + 1}: ${round.request}\n(Results left out to save space.)`;
      }
    }
    return EXPLORATION_HEADER + SEPARATOR + sections.join(SEPARATOR);
  }
}
