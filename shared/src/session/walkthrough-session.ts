import { followUpPrompt, questionPrompt, reloadPrompt, stepQuestionPrompt } from "@/shared/src/index.ts";
import type { AgentId, ChatId, RecentChat, ReliedPath, StepCursor } from "@/shared/src/index.ts";
import { Role } from "@/shared/src/model.ts";

import type { AgentConversation } from "./agent/agent-conversation.ts";
import { AnswerTargetKind } from "./agent/agent-conversation.ts";
import type { SessionStore } from "./state/session-store.ts";
import { currentStep, IDLE, moveBy, moveTo, walkthroughOf } from "./state/snapshot.ts";
import { encodeSwapState } from "./state/swap-state.ts";
import type { SwapState } from "./state/swap-state.ts";

interface SessionParts {
  readonly store: SessionStore;
  readonly conversation: AgentConversation;
  /** The chats kept from earlier. */
  readonly history: {
    find(id: ChatId): Pick<RecentChat, "id" | "turns" | "sessionId" | "agent"> | undefined;
  };
  /** Makes `agent` the chosen agent (a reopened chat continues with the agent that answered it). */
  readonly chooseAgent: (agent: AgentId | undefined) => Promise<void>;
}

/** One workspace's walkthrough chat: the entry point every UI calls. State lives in the store. */
export function createWalkthroughSession({ store, conversation, history, chooseAgent }: SessionParts) {
  async function ask(question: string) {
    const text = question.trim();
    if (text === "") {
      return;
    }

    store.addTurn({
      role: Role.USER,
      text
    });
    await conversation.send({ prompt: questionPrompt(text) });
  }

  /** A reply about the step on screen joins that step's conversation; without a step it is a turn of the chat. */
  async function reply(text: string) {
    const trimmed = text.trim();
    if (trimmed === "") {
      return;
    }

    const { cursor } = store.current;
    const step = currentStep(store.current);
    if (cursor === undefined || step === undefined) {
      store.addTurn({
        role: Role.USER,
        text: trimmed
      });
      await conversation.send({
        prompt: followUpPrompt({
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
      prompt: stepQuestionPrompt({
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
      snapshot: store.current,
      turn: cursor.turn
    });
    if (walkthrough === undefined) {
      return;
    }

    await conversation.send({
      prompt: reloadPrompt({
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
    conversation.cancel();
    store.update(snapshot => ({
      ...snapshot,
      ...IDLE
    }));
  }

  function move(delta: 1 | -1) {
    store.update(snapshot =>
      moveBy({
        snapshot,
        delta
      })
    );
  }

  function goTo(cursor: StepCursor) {
    store.update(snapshot =>
      moveTo({
        snapshot,
        target: cursor
      })
    );
  }

  /** Forgets the conversation; the next question starts a new agent session. */
  function reset() {
    conversation.resume(undefined);
    store.clearTurns();
  }

  async function openChat(id: ChatId) {
    const chat = history.find(id);
    if (chat === undefined) {
      return;
    }

    await chooseAgent(chat.agent);
    conversation.resume(chat.sessionId);
    store.load({
      id: chat.id,
      turns: chat.turns
    });
    await conversation.refreshAgent();
  }

  /** The chat on screen, for the next version of the extension to take over. */
  function keptForSwap() {
    return encodeSwapState({
      snapshot: store.current,
      sessionId: conversation.sessionId
    });
  }

  /** Shows what an earlier version of the extension had on screen. */
  function takeOver({ id, turns, sessionId, cursor }: SwapState) {
    conversation.resume(sessionId);
    // One change, so that no other step is shown on the way to the one that was open
    store.load({
      id,
      turns,
      cursor
    });
  }

  /** The running answer, let go of for the next version of the extension. */
  function handOverRun() {
    const { progress, streamingText, answering } = store.current;
    const run = conversation.handOver();
    return (
      run && {
        run,
        progress,
        streamingText,
        answering
      }
    );
  }

  /** Goes on with an answer an earlier version was getting. */
  function resumeRun({ run, progress, streamingText, answering }: NonNullable<ReturnType<typeof handOverRun>>) {
    store.update(snapshot => ({
      ...snapshot,
      isBusy: true,
      progress,
      streamingText,
      answering
    }));
    conversation.adopt(run);
  }

  return {
    get current() {
      return store.current;
    },
    subscribe: store.subscribe,
    ask,
    reply,
    reload,
    cancel,
    next: () => move(1),
    previous: () => move(-1),
    goTo,
    reset,
    openChat,
    keptForSwap,
    takeOver,
    handOverRun,
    resumeRun,
    refresh: conversation.refreshAgent
  };
}

/** What `createWalkthroughSession` returns. */
export type WalkthroughSession = ReturnType<typeof createWalkthroughSession>;
