import type { AgentEvent, ChatReply, ChatTransport } from "@/shared/src/agent-contract.ts";
import { ChatReplyType } from "@/shared/src/agent-contract.ts";
import { askThroughOutages } from "@/shared/src/agent/resume/ask-through-outages.ts";
import type { ProcessEnd, StreamSignal } from "@/shared/src/agent/run/run-transcript.ts";
import { createRunTranscript } from "@/shared/src/agent/run/run-transcript.ts";
import { ProcessEndKind, StreamSignalKind } from "@/shared/src/agent/run/run-transcript.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import type { SessionId } from "@/shared/src/model.ts";

import type { ExploreStep, LoopStep } from "./tool-loop.ts";
import { createToolLoop, DEFAULT_MAX_ROUNDS, type ToolLoop } from "./tool-loop.ts";
import { LoopStepKind } from "./tool-loop.ts";
import type { ToolCall, ToolResult } from "./tool-protocol.ts";

export interface TextToolAgentOptions {
  readonly serviceName: string;
  readonly transport: ChatTransport;
  readonly tools: (call: ToolCall) => Promise<ToolResult>;
  readonly maxRounds?: number;
}

type Answered = Extract<ChatReply, { readonly type: typeof ChatReplyType.ANSWERED }>;

const CANCELLED: ProcessEnd = { kind: ProcessEndKind.CANCELLED };

async function explore({
  options,
  loop,
  step,
  accept
}: {
  options: TextToolAgentOptions;
  loop: ToolLoop;
  step: ExploreStep;
  accept: (signal: StreamSignal) => void;
}) {
  if (step.prose.trim() !== "") {
    accept({
      kind: StreamSignalKind.TEXT_BLOCK,
      text: step.prose
    });
  }

  const results: ToolResult[] = [];
  for (const call of step.calls) {
    const result = await options.tools(call);
    accept({
      kind: StreamSignalKind.PROGRESS,
      text: result.progress
    });
    results.push(result);
  }
  loop.record({
    step,
    results
  });
}

/** Handles one reply; true when the run has ended. */
async function handleReply({
  options,
  loop,
  reply,
  accept
}: {
  options: TextToolAgentOptions;
  loop: ToolLoop;
  reply: Answered;
  accept: (signal: StreamSignal) => void;
}) {
  const step: LoopStep = loop.read(reply.text);
  switch (step.kind) {
    case LoopStepKind.ANSWER:
      accept({
        kind: StreamSignalKind.RESULT,
        text: step.text
      });
      return true;
    case LoopStepKind.OUT_OF_ROUNDS:
      accept({
        kind: StreamSignalKind.FAILURE,
        message: `${options.serviceName} still asked for files after ${options.maxRounds ?? DEFAULT_MAX_ROUNDS} messages`
      });
      return true;
    case LoopStepKind.EXPLORE:
      await explore({
        options,
        loop,
        step,
        accept
      });
      return false;
  }
}

async function runAgent({
  options,
  task,
  session,
  emit,
  signal
}: {
  options: TextToolAgentOptions;
  task: string;
  session: SessionId | undefined;
  emit: (events: readonly AgentEvent[]) => void;
  signal: AbortSignal;
}) {
  const maxRounds = options.maxRounds ?? DEFAULT_MAX_ROUNDS;
  const transcript = createRunTranscript();
  function accept(next: StreamSignal) {
    return emit(transcript.accept(next));
  }
  const loop = createToolLoop({
    task,
    maxRounds
  });
  let isSessionKnown = session !== undefined;
  if (session !== undefined) {
    accept({
      kind: StreamSignalKind.SESSION,
      id: session
    });
  }

  for (;;) {
    if (signal.aborted) {
      emit(transcript.end(CANCELLED));
      return;
    }

    const asking: StreamSignal = {
      kind: StreamSignalKind.PROGRESS,
      text: `Asking ${options.serviceName} (message ${loop.round} of ${maxRounds})`
    };
    accept(asking);
    const prompt = loop.prompt();
    const reply = await askThroughOutages({
      ask: () =>
        options.transport.ask({
          prompt,
          signal
        }),
      onWaiting: () =>
        accept({
          kind: StreamSignalKind.PROGRESS,
          text: translate("waiting_for_connection")
        }),
      onResending: () => accept(asking),
      signal
    });
    if (signal.aborted) {
      emit(transcript.end(CANCELLED));
      return;
    }

    if (reply.type === ChatReplyType.FAILED) {
      accept({
        kind: StreamSignalKind.FAILURE,
        message: reply.message,
        // Already waited out as far as it is worth: the run is not to be started over
        ...(reply.network === undefined ? {} : { isNetwork: false })
      });
      return;
    }

    if (reply.conversation !== undefined && !isSessionKnown) {
      isSessionKnown = true;
      accept({
        kind: StreamSignalKind.SESSION,
        id: reply.conversation
      });
    }

    const isDone = await handleReply({
      options,
      loop,
      reply,
      accept
    });
    if (isDone) {
      return;
    }
  }
}

/**
 * Answers one request through a chat service that cannot read files, by running `ToolLoop` against it with `tools`.
 * Model-agnostic: anything behind a `ChatTransport` works. Events go through `RunTranscript`, so a run ends with
 * exactly one `finished` or `failed`.
 */
export function createTextToolAgent(options: TextToolAgentOptions) {
  return {
    run: (request: Omit<Parameters<typeof runAgent>[0], "options">) =>
      runAgent({
        options,
        ...request
      })
  };
}
