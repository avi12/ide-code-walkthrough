// One run of an agent that answers inside this process: its events, ending once, and the turn it leaves to follow up.
import type { AgentEvent, AgentRequest, AgentRun } from "@/shared/src/agent-contract.ts";
import { AgentEventType } from "@/shared/src/agent-contract.ts";

import type { ConversationMemory } from "./conversation-memory.ts";

export interface RunControls {
  readonly request: AgentRequest;
  readonly deliver: (event: AgentEvent) => void;
  readonly signal: AbortSignal;
}

/** Starts `execute`; nothing is delivered after the run finished or failed, and a thrown error fails it. */
export function startAgentRun({
  request,
  onEvent,
  memory,
  execute
}: {
  request: AgentRequest;
  onEvent: (event: AgentEvent) => void;
  memory: ConversationMemory;
  execute: (controls: RunControls) => Promise<void>;
}) {
  const controller = new AbortController();
  let isEnded = false;
  function deliver(event: AgentEvent) {
    if (isEnded) {
      return;
    }

    isEnded = event.type === AgentEventType.FINISHED || event.type === AgentEventType.FAILED;

    const isRememberable = event.type === AgentEventType.FINISHED && event.sessionId !== undefined;
    if (isRememberable) {
      memory.remember({
        id: event.sessionId,
        request: request.prompt,
        answer: event.text
      });
    }

    onEvent(event);
  }

  void execute({
    request,
    deliver,
    signal: controller.signal
  }).catch((error: unknown) => {
    deliver({
      type: AgentEventType.FAILED,
      message: error instanceof Error ? error.message : "The agent failed"
    });
  });
  return { cancel: () => controller.abort() } satisfies AgentRun;
}
