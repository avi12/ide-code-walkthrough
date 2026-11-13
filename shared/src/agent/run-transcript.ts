import type { AgentEvent } from "@/shared/src/agent-contract.ts";
import type { SessionId } from "@/shared/src/model.ts";

/** What one line of an agent's stream means, before it becomes an `AgentEvent`. */
export type StreamSignal =
  | {
      readonly kind: "session";
      readonly id: SessionId;
    }
  | {
      readonly kind: "progress";
      readonly text: string;
    }
  /** A piece of an assistant message that is still streaming. */
  | {
      readonly kind: "text-delta";
      readonly text: string;
    }
  /** A whole assistant message that was not streamed piece by piece. */
  | {
      readonly kind: "text-block";
      readonly text: string;
    }
  /** The streamed message is complete; the next text starts a new message. */
  | { readonly kind: "block-end" }
  /** The run succeeded; `text` is the agent's own final answer when it reports one. */
  | {
      readonly kind: "result";
      readonly text: string | undefined;
    }
  /** A problem the agent may recover from; reported only if the process then fails. */
  | {
      readonly kind: "warning";
      readonly message: string;
    }
  | {
      readonly kind: "failure";
      readonly message: string;
    };

export type ProcessEnd =
  | {
      readonly kind: "exited";
      readonly code: number;
      readonly stderrTail: string;
    }
  | { readonly kind: "cancelled" }
  | {
      readonly kind: "launch-failed";
      readonly message: string;
    };

export const CANCELLED_MESSAGE = "Cancelled";

const BLOCK_BREAK = "\n\n";
const MAX_ERROR_LENGTH = 400;
const WALKTHROUGH_FENCE = "```walkthrough";

/**
 * Turns a run's signals into events: one `session` per id, streamed text with message breaks, and exactly one
 * `finished` or `failed`, whichever comes first of a result, a failure or the process end.
 */
export class RunTranscript {
  private text = "";
  private lastBlock = "";
  private isBlockOpen = false;
  private sessionId: SessionId | undefined;
  private lastWarning: string | undefined;
  private isEnded = false;

  accept(signal: StreamSignal) {
    if (this.isEnded) {
      return [] satisfies AgentEvent[];
    }

    switch (signal.kind) {
      case "session":
        return this.session(signal.id);
      case "progress":
        return [
          {
            type: "progress",
            text: signal.text
          }
        ] satisfies AgentEvent[];
      case "text-delta":
        return this.appendDelta(signal.text);
      case "text-block":
        return this.appendBlock(signal.text);
      case "block-end":
        this.isBlockOpen = false;
        return [] satisfies AgentEvent[];
      case "result":
        return [this.finished(signal.text)] satisfies AgentEvent[];
      case "warning":
        this.lastWarning = signal.message;
        return [
          {
            type: "progress",
            text: signal.message
          }
        ] satisfies AgentEvent[];
      case "failure":
        return [this.failed(signal.message)] satisfies AgentEvent[];
    }
  }

  end(end: ProcessEnd) {
    if (this.isEnded) {
      return [] satisfies AgentEvent[];
    }

    switch (end.kind) {
      case "cancelled":
        return [this.failed(CANCELLED_MESSAGE)] satisfies AgentEvent[];
      case "launch-failed":
        return [this.failed(end.message)] satisfies AgentEvent[];
      case "exited":
        return [this.exited(end)] satisfies AgentEvent[];
    }
  }

  private exited(end: Extract<ProcessEnd, { readonly kind: "exited" }>) {
    if (end.code === 0) {
      return this.finished(undefined);
    }

    const tail = end.stderrTail.trim().slice(-MAX_ERROR_LENGTH);
    const reason = this.lastWarning ?? (tail === "" ? undefined : tail);
    return this.failed(reason ?? `The agent exited with code ${end.code}`);
  }

  private session(id: SessionId) {
    if (id === this.sessionId) {
      return [] satisfies AgentEvent[];
    }

    this.sessionId = id;
    return [
      {
        type: "session",
        sessionId: id
      }
    ] satisfies AgentEvent[];
  }

  private appendDelta(delta: string) {
    if (delta === "") {
      return [] satisfies AgentEvent[];
    }

    const events: AgentEvent[] = [];
    if (!this.isBlockOpen) {
      events.push(...this.startBlock());
      this.isBlockOpen = true;
    }

    this.text += delta;
    this.lastBlock += delta;
    events.push({
      type: "delta",
      text: delta
    });
    return events;
  }

  private appendBlock(block: string) {
    if (block.trim() === "") {
      return [] satisfies AgentEvent[];
    }

    const events = this.startBlock();
    this.text += block;
    this.lastBlock += block;
    this.isBlockOpen = false;
    return [
      ...events,
      {
        type: "delta",
        text: block
      }
    ] satisfies AgentEvent[];
  }

  private startBlock() {
    this.lastBlock = "";

    if (this.text === "") {
      return [] satisfies AgentEvent[];
    }

    this.text += BLOCK_BREAK;
    return [
      {
        type: "delta",
        text: BLOCK_BREAK
      }
    ] satisfies AgentEvent[];
  }

  private finished(reported: string | undefined) {
    this.isEnded = true;
    const answer = this.finalAnswer(reported);
    if (answer.trim() === "") {
      return {
        type: "failed",
        message: this.lastWarning ?? "The agent returned no answer"
      } satisfies AgentEvent;
    }

    return {
      type: "finished",
      text: answer,
      sessionId: this.sessionId
    } satisfies AgentEvent;
  }

  /** The last message is the answer; earlier ones are narration such as "Let me read X", unless they hold the block. */
  private finalAnswer(reported: string | undefined) {
    const candidate = reported !== undefined && reported.trim() !== "" ? reported : this.lastBlock;
    const isBlockOnlyInEarlierText = !candidate.includes(WALKTHROUGH_FENCE) && this.text.includes(WALKTHROUGH_FENCE);
    return isBlockOnlyInEarlierText ? this.text : candidate;
  }

  private failed(message: string) {
    this.isEnded = true;
    return {
      type: "failed",
      message
    } satisfies AgentEvent;
  }
}
