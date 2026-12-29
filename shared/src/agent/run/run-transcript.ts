import type { AgentEvent } from "@/shared/src/agent-contract.ts";
import { AgentEventType } from "@/shared/src/agent-contract.ts";
import type { SessionId } from "@/shared/src/model.ts";
import { BLOCK_TAG } from "@/shared/src/walkthrough/parsing/walkthrough-prompt.ts";

export const StreamSignalKind = {
  SESSION: "session",
  PROGRESS: "progress",
  TEXT_DELTA: "text-delta",
  TEXT_BLOCK: "text-block",
  BLOCK_END: "block-end",
  RESULT: "result",
  WARNING: "warning",
  FAILURE: "failure"
} as const;

/** What one line of an agent's stream means, before it becomes an `AgentEvent`. */
export type StreamSignal =
  | {
      readonly kind: typeof StreamSignalKind.SESSION;
      readonly id: SessionId;
    }
  | {
      readonly kind: typeof StreamSignalKind.PROGRESS;
      readonly text: string;
    }
  /** A piece of an assistant message that is still streaming. */
  | {
      readonly kind: typeof StreamSignalKind.TEXT_DELTA;
      readonly text: string;
    }
  /** A whole assistant message that was not streamed piece by piece. */
  | {
      readonly kind: typeof StreamSignalKind.TEXT_BLOCK;
      readonly text: string;
    }
  /** The streamed message is complete; the next text starts a new message. */
  | { readonly kind: typeof StreamSignalKind.BLOCK_END }
  /** The run succeeded; `text` is the agent's own final answer when it reports one. */
  | {
      readonly kind: typeof StreamSignalKind.RESULT;
      readonly text: string | undefined;
    }
  /** A problem the agent may recover from; reported only if the process then fails. */
  | {
      readonly kind: typeof StreamSignalKind.WARNING;
      readonly message: string;
    }
  | {
      readonly kind: typeof StreamSignalKind.FAILURE;
      readonly message: string;
      readonly isNetwork?: boolean;
    };

export const ProcessEndKind = {
  EXITED: "exited",
  CANCELLED: "cancelled",
  LAUNCH_FAILED: "launch-failed"
} as const;

export type ProcessEnd =
  | {
      readonly kind: typeof ProcessEndKind.EXITED;
      readonly code: number;
      readonly stderrTail: string;
    }
  | { readonly kind: typeof ProcessEndKind.CANCELLED }
  | {
      readonly kind: typeof ProcessEndKind.LAUNCH_FAILED;
      readonly message: string;
    };

export const CANCELLED_MESSAGE = "Cancelled";

const BLOCK_BREAK = "\n\n";
const MAX_ERROR_LENGTH = 400;
const WALKTHROUGH_FENCE = "```" + BLOCK_TAG;

/**
 * Turns a run's signals into events: one `session` per id, streamed text with message breaks, and exactly one
 * `finished` or `failed`, whichever comes first of a result, a failure or the process end.
 */
export function createRunTranscript() {
  let text = "";
  let lastBlock = "";
  let isBlockOpen = false;
  let sessionId: SessionId | undefined;
  let lastWarning: string | undefined;
  let isEnded = false;

  function failed({ message, isNetwork }: { message: string; isNetwork?: boolean | undefined }) {
    isEnded = true;
    return {
      type: AgentEventType.FAILED,
      message,
      ...(isNetwork === undefined ? {} : { isNetwork })
    } satisfies AgentEvent;
  }

  /** The last message is the answer; earlier ones are narration such as "Let me read X", unless they hold the block. */
  function finalAnswer(reported: string | undefined) {
    const candidate = reported !== undefined && reported.trim() !== "" ? reported : lastBlock;
    const isBlockOnlyInEarlierText = !candidate.includes(WALKTHROUGH_FENCE) && text.includes(WALKTHROUGH_FENCE);
    return isBlockOnlyInEarlierText ? text : candidate;
  }

  function finished(reported: string | undefined) {
    isEnded = true;
    const answer = finalAnswer(reported);
    if (answer.trim() === "") {
      return {
        type: AgentEventType.FAILED,
        message: lastWarning ?? "The agent returned no answer"
      } satisfies AgentEvent;
    }

    return {
      type: AgentEventType.FINISHED,
      text: answer,
      sessionId
    } satisfies AgentEvent;
  }

  function exited(end: Extract<ProcessEnd, { readonly kind: typeof ProcessEndKind.EXITED }>) {
    if (end.code === 0) {
      return finished(undefined);
    }

    const tail = end.stderrTail.trim().slice(-MAX_ERROR_LENGTH);
    const reason = lastWarning ?? (tail === "" ? undefined : tail);
    return failed({ message: reason ?? `The agent exited with code ${end.code}` });
  }

  function session(id: SessionId) {
    if (id === sessionId) {
      return [] satisfies AgentEvent[];
    }

    sessionId = id;
    return [
      {
        type: AgentEventType.SESSION,
        sessionId: id
      }
    ];
  }

  function startBlock() {
    lastBlock = "";

    if (text === "") {
      return [] satisfies AgentEvent[];
    }

    text += BLOCK_BREAK;
    return [
      {
        type: AgentEventType.DELTA,
        text: BLOCK_BREAK
      }
    ];
  }

  function appendDelta(delta: string) {
    if (delta === "") {
      return [] satisfies AgentEvent[];
    }

    const opening = isBlockOpen ? ([] satisfies AgentEvent[]) : startBlock();
    isBlockOpen = true;
    text += delta;
    lastBlock += delta;
    return [
      ...opening,
      {
        type: AgentEventType.DELTA,
        text: delta
      }
    ];
  }

  function appendBlock(block: string) {
    if (block.trim() === "") {
      return [] satisfies AgentEvent[];
    }

    const opening = startBlock();
    text += block;
    lastBlock += block;
    isBlockOpen = false;
    return [
      ...opening,
      {
        type: AgentEventType.DELTA,
        text: block
      }
    ];
  }

  function signalEvents(signal: StreamSignal) {
    if (isEnded) {
      return [] satisfies AgentEvent[];
    }

    switch (signal.kind) {
      case StreamSignalKind.SESSION:
        return session(signal.id);
      case StreamSignalKind.PROGRESS:
        return [
          {
            type: AgentEventType.PROGRESS,
            text: signal.text
          }
        ];
      case StreamSignalKind.TEXT_DELTA:
        return appendDelta(signal.text);
      case StreamSignalKind.TEXT_BLOCK:
        return appendBlock(signal.text);
      case StreamSignalKind.BLOCK_END:
        isBlockOpen = false;
        return [] satisfies AgentEvent[];
      case StreamSignalKind.RESULT:
        return [finished(signal.text)];
      case StreamSignalKind.WARNING:
        lastWarning = signal.message;
        return [
          {
            type: AgentEventType.PROGRESS,
            text: signal.message
          }
        ];
      case StreamSignalKind.FAILURE:
        return [
          failed({
            message: signal.message,
            isNetwork: signal.isNetwork
          })
        ];
    }
  }

  function endEvents(end: ProcessEnd) {
    if (isEnded) {
      return [] satisfies AgentEvent[];
    }

    switch (end.kind) {
      case ProcessEndKind.CANCELLED:
        return [failed({ message: CANCELLED_MESSAGE })];
      case ProcessEndKind.LAUNCH_FAILED:
        return [failed({ message: end.message })];
      case ProcessEndKind.EXITED:
        return [exited(end)];
    }
  }

  return {
    accept(signal: StreamSignal) {
      return toEvents(signalEvents(signal));
    },
    end(end: ProcessEnd) {
      return toEvents(endEvents(end));
    }
  };
}

/** Gives the differently shaped lists one type, which a caller can flatten. */
function toEvents(events: readonly AgentEvent[]) {
  return events;
}

/** One run's transcript. */
export type RunTranscript = ReturnType<typeof createRunTranscript>;
