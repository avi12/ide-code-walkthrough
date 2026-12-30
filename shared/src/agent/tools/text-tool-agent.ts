import type { AgentEvent, ChatTransport } from "@/shared/src/agent-contract.ts";
import { ChatReplyType } from "@/shared/src/agent-contract.ts";
import { askThroughOutages } from "@/shared/src/agent/resume/ask-through-outages.ts";
import type { StreamSignal } from "@/shared/src/agent/run/run-transcript.ts";
import { createRunTranscript, ProcessEndKind, StreamSignalKind } from "@/shared/src/agent/run/run-transcript.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import type { SessionId } from "@/shared/src/model.ts";

import type { ExploreStep } from "./tool-loop.ts";
import { createToolLoop, LoopStepKind } from "./tool-loop.ts";
import type { ToolCall, ToolResult } from "./tool-protocol.ts";

const MAX_ROUNDS = 6;

/**
 * Answers one request through a chat service that cannot read files, by running `ToolLoop` against it with `tools`.
 * Model-agnostic: anything behind a `ChatTransport` works. Events go through `RunTranscript`, so a run ends with
 * exactly one `finished` or `failed`.
 */
export async function runTextToolAgent({
  serviceName,
  transport,
  tools,
  maxRounds = MAX_ROUNDS,
  task,
  session,
  emit,
  signal
}: {
  serviceName: string;
  transport: ChatTransport;
  tools: (call: ToolCall) => Promise<ToolResult>;
  maxRounds?: number;
  task: string;
  session: SessionId | undefined;
  emit: (events: readonly AgentEvent[]) => void;
  signal: AbortSignal;
}) {
  const transcript = createRunTranscript();
  const loop = createToolLoop({
    task,
    maxRounds
  });

  function accept(next: StreamSignal) {
    emit(transcript.accept(next));
  }

  async function explore(step: ExploreStep) {
    accept({
      kind: StreamSignalKind.TEXT_BLOCK,
      text: step.prose
    });
    const results: ToolResult[] = [];
    for (const call of step.calls) {
      const result = await tools(call);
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

  let isSessionKnown = session !== undefined;
  if (session !== undefined) {
    accept({
      kind: StreamSignalKind.SESSION,
      id: session
    });
  }

  while (!signal.aborted) {
    const asking: StreamSignal = {
      kind: StreamSignalKind.PROGRESS,
      text: `Asking ${serviceName} (message ${loop.round} of ${maxRounds})`
    };
    accept(asking);
    const prompt = loop.prompt();
    const reply = await askThroughOutages({
      ask: () =>
        transport.ask({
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
      break;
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

    const step = loop.read(reply.text);
    switch (step.kind) {
      case LoopStepKind.ANSWER:
        accept({
          kind: StreamSignalKind.RESULT,
          text: step.text
        });
        return;
      case LoopStepKind.OUT_OF_ROUNDS:
        accept({
          kind: StreamSignalKind.FAILURE,
          message: `${serviceName} still asked for files after ${maxRounds} messages`
        });
        return;
      case LoopStepKind.EXPLORE:
        await explore(step);
        break;
    }
  }
  emit(transcript.end({ kind: ProcessEndKind.CANCELLED }));
}
