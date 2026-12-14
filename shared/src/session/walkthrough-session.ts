import type { AgentId, ChatId, ReliedPath, StepCursor, RecentChat as StoredChat } from "@/shared/src/index.ts";
import { Role } from "@/shared/src/model.ts";

import type { AgentConversation } from "./agent/agent-conversation.ts";
import { AnswerTargetKind } from "./agent/agent-conversation.ts";
import type { PromptBuilder } from "./agent/agent-ports.ts";
import type { SessionListener, SessionStore } from "./state/session-store.ts";
import { currentStep, moveBy, moveTo, walkthroughOf } from "./state/snapshot.ts";
import { encodeSwapState } from "./state/swap-state.ts";
import type { SwapState } from "./state/swap-state.ts";

/** A chat kept from earlier. */
export type RecentChat = Pick<StoredChat, "id" | "turns" | "sessionId" | "agent">;

export interface ChatHistory {
  find(id: ChatId): RecentChat | undefined;
}

export interface SessionParts {
  readonly store: SessionStore;
  readonly conversation: AgentConversation;
  readonly prompts: PromptBuilder;
  readonly history: ChatHistory;
  /** Makes `agent` the chosen agent (a reopened chat continues with the agent that answered it). */
  readonly chooseAgent: (agent: AgentId | undefined) => Promise<void>;
}

/** One workspace's walkthrough chat: the entry point every UI calls. State lives in the store. */
export function createWalkthroughSession(parts: SessionParts) {
  function subscribe(listener: SessionListener) {
    return parts.store.subscribe(listener);
  }

  async function ask(question: string) {
    const text = question.trim();
    if (text === "") {
      return;
    }

    parts.store.addTurn({
      role: Role.USER,
      text
    });
    await parts.conversation.send({ prompt: parts.prompts.question(text) });
  }

  /** A reply about the step on screen joins that step's conversation; without a step it is a turn of the chat. */
  async function reply(text: string) {
    const trimmed = text.trim();
    if (trimmed === "") {
      return;
    }

    const { store, conversation, prompts } = parts;
    const { cursor } = parts.store.current;
    const step = currentStep(parts.store.current);
    if (cursor === undefined || step === undefined) {
      store.addTurn({
        role: Role.USER,
        text: trimmed
      });
      await conversation.send({
        prompt: prompts.followUp({
          text: trimmed,
          step: undefined
        })
      });
      return;
    }

    store.addStepMessage({
      target: cursor,
      message: {
        role: Role.USER,
        text: trimmed
      }
    });
    await conversation.send({
      prompt: prompts.stepQuestion({
        text: trimmed,
        step
      }),
      into: {
        kind: AnswerTargetKind.THREAD,
        step: cursor
      }
    });
  }

  /** Asks the agent to rewrite the steps from `fromIndex` on; the answer replaces them in the same turn. */
  async function reload({
    cursor,
    changed,
    isInPlace = false
  }: {
    cursor: StepCursor;
    changed: readonly ReliedPath[];
    isInPlace?: boolean;
  }) {
    const walkthrough = walkthroughOf({
      snapshot: parts.store.current,
      turn: cursor.turn
    });
    if (walkthrough === undefined) {
      return;
    }

    await parts.conversation.send({
      prompt: parts.prompts.reload({
        walkthrough,
        fromIndex: cursor.stepIndex,
        changed
      }),
      into: {
        kind: AnswerTargetKind.RELOAD,
        turn: cursor.turn,
        fromIndex: cursor.stepIndex,
        isInPlace
      }
    });
  }

  function cancel() {
    parts.conversation.cancel();
    parts.store.update(snapshot => ({
      ...snapshot,
      isBusy: false,
      progress: undefined,
      streamingText: "",
      answering: undefined
    }));
  }

  function next() {
    parts.store.update(snapshot =>
      moveBy({
        snapshot,
        delta: 1
      })
    );
  }

  function previous() {
    parts.store.update(snapshot =>
      moveBy({
        snapshot,
        delta: -1
      })
    );
  }

  function goTo(cursor: StepCursor) {
    parts.store.update(snapshot =>
      moveTo({
        snapshot,
        target: cursor
      })
    );
  }

  /** Forgets the conversation; the next question starts a new agent session. */
  function reset() {
    parts.conversation.forget();
    parts.store.clearTurns();
  }

  async function openChat(id: ChatId) {
    const chat = parts.history.find(id);
    if (chat === undefined) {
      return false;
    }

    await parts.chooseAgent(chat.agent);
    parts.conversation.resume(chat.sessionId);
    parts.store.load({
      id: chat.id,
      turns: chat.turns
    });
    await parts.conversation.refreshAgent();
    return true;
  }

  /** The chat on screen, for the next version of the extension to take over. */
  function keptForSwap() {
    return encodeSwapState({
      snapshot: parts.store.current,
      sessionId: parts.conversation.sessionId
    });
  }

  /** Shows what an earlier version of the extension had on screen. */
  function takeOver({ id, turns, sessionId, cursor }: SwapState) {
    parts.conversation.resume(sessionId);
    // One change, so that no other step is shown on the way to the one that was open
    parts.store.load({
      id,
      turns,
      cursor
    });
  }

  /** The running answer, let go of for the next version of the extension. */
  function handOverRun() {
    const busy = parts.store.current;
    const run = parts.conversation.handOver();
    return run === undefined
      ? undefined
      : {
          run,
          progress: busy.progress,
          streamingText: busy.streamingText,
          answering: busy.answering
        };
  }

  /** Goes on with an answer an earlier version was getting. */
  function resumeRun({ run, progress, streamingText, answering }: NonNullable<ReturnType<typeof handOverRun>>) {
    parts.store.update(snapshot => ({
      ...snapshot,
      isBusy: true,
      progress,
      streamingText,
      answering
    }));
    parts.conversation.adopt(run);
  }

  async function refresh() {
    await parts.conversation.refreshAgent();
  }

  return {
    get current() {
      return parts.store.current;
    },
    subscribe,
    ask,
    reply,
    reload,
    cancel,
    next,
    previous,
    goTo,
    reset,
    openChat,
    keptForSwap,
    takeOver,
    handOverRun,
    resumeRun,
    refresh
  };
}

/** What `createWalkthroughSession` returns. */
export type WalkthroughSession = ReturnType<typeof createWalkthroughSession>;
