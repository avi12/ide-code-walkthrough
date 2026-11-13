import type { AgentEvent, ChatReply, ChatTransport } from "@/shared/src/agent-contract.ts";
import type { SessionId } from "@/shared/src/model.ts";

import type { ProcessEnd, StreamSignal } from "./run-transcript.ts";
import { RunTranscript } from "./run-transcript.ts";
import type { ExploreStep, LoopStep } from "./tool-loop.ts";
import { DEFAULT_MAX_ROUNDS, ToolLoop } from "./tool-loop.ts";
import type { ToolCall, ToolResult } from "./tool-protocol.ts";

export interface TextToolAgentOptions {
  readonly serviceName: string;
  readonly transport: ChatTransport;
  readonly tools: (call: ToolCall) => Promise<ToolResult>;
  readonly maxRounds?: number;
}

type Answered = Extract<ChatReply, { readonly type: "answered" }>;

const CANCELLED: ProcessEnd = { kind: "cancelled" };

/**
 * Answers one request through a chat service that cannot read files, by running `ToolLoop` against it with `tools`.
 * Model-agnostic: anything behind a `ChatTransport` works. Events go through `RunTranscript`, so a run ends with
 * exactly one `finished` or `failed`.
 */
export class TextToolAgent {
  private readonly maxRounds: number;

  constructor(private readonly options: TextToolAgentOptions) {
    this.maxRounds = options.maxRounds ?? DEFAULT_MAX_ROUNDS;
  }

  async run({
    task,
    session,
    emit,
    signal
  }: {
    task: string;
    session: SessionId | undefined;
    emit: (events: readonly AgentEvent[]) => void;
    signal: AbortSignal;
  }) {
    const transcript = new RunTranscript();
    function accept(next: StreamSignal) {
      return emit(transcript.accept(next));
    }
    const loop = new ToolLoop({
      task,
      maxRounds: this.maxRounds
    });
    let isSessionKnown = session !== undefined;
    if (session !== undefined) {
      accept({
        kind: "session",
        id: session
      });
    }

    for (;;) {
      if (signal.aborted) {
        emit(transcript.end(CANCELLED));
        return;
      }

      accept({
        kind: "progress",
        text: `Asking ${this.options.serviceName} (message ${loop.round} of ${this.maxRounds})`
      });
      const reply = await this.options.transport.ask({
        prompt: loop.prompt(),
        signal
      });
      if (signal.aborted) {
        emit(transcript.end(CANCELLED));
        return;
      }

      if (reply.type === "failed") {
        accept({
          kind: "failure",
          message: reply.message
        });
        return;
      }

      if (reply.conversation !== undefined && !isSessionKnown) {
        isSessionKnown = true;
        accept({
          kind: "session",
          id: reply.conversation
        });
      }

      const isDone = await this.step({
        loop,
        reply,
        accept
      });
      if (isDone) {
        return;
      }
    }
  }

  /** Handles one reply; true when the run has ended. */
  private async step({
    loop,
    reply,
    accept
  }: {
    loop: ToolLoop;
    reply: Answered;
    accept: (signal: StreamSignal) => void;
  }) {
    const step: LoopStep = loop.read(reply.text);
    switch (step.kind) {
      case "answer":
        accept({
          kind: "result",
          text: step.text
        });
        return true;
      case "out-of-rounds":
        accept({
          kind: "failure",
          message: `${this.options.serviceName} still asked for files after ${this.maxRounds} messages`
        });
        return true;
      case "explore":
        await this.explore({
          loop,
          step,
          accept
        });
        return false;
    }
  }

  private async explore({
    loop,
    step,
    accept
  }: {
    loop: ToolLoop;
    step: ExploreStep;
    accept: (signal: StreamSignal) => void;
  }) {
    if (step.prose.trim() !== "") {
      accept({
        kind: "text-block",
        text: step.prose
      });
    }

    const results: ToolResult[] = [];
    for (const call of step.calls) {
      const result = await this.options.tools(call);
      accept({
        kind: "progress",
        text: result.progress
      });
      results.push(result);
    }
    loop.record({
      step,
      results
    });
  }
}
