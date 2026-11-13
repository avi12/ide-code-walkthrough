import type { AgentId, ChatId, ChatTurn, SessionId, StepCursor } from "@ide-code-walkthrough/shared";

import type { PromptBuilder } from "@/vscode/src/ports/agent-ports.ts";

import type { AgentConversation } from "./agent-conversation.ts";
import type { SessionListener, SessionStore } from "./session-store.ts";
import { currentStep, moveBy, moveTo } from "./snapshot.ts";

/** A chat kept from earlier. */
export interface RecentChat {
  readonly id: ChatId;
  readonly turns: readonly ChatTurn[];
  readonly sessionId: SessionId | undefined;
  readonly agent: AgentId | undefined;
}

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
export class WalkthroughSession {
  readonly #parts: SessionParts;

  constructor(parts: SessionParts) {
    this.#parts = parts;
  }

  get current() {
    return this.#parts.store.current;
  }

  subscribe(listener: SessionListener) {
    return this.#parts.store.subscribe(listener);
  }

  async ask(question: string) {
    const text = question.trim();
    if (text === "") {
      return;
    }

    this.#parts.store.addTurn({
      role: "user",
      text
    });
    await this.#parts.conversation.send({ prompt: this.#parts.prompts.question(text) });
  }

  /** A reply to the walkthrough, about the step on screen when there is one. */
  async reply(text: string) {
    const trimmed = text.trim();
    if (trimmed === "") {
      return;
    }

    const step = currentStep(this.current);
    this.#parts.store.addTurn({
      role: "user",
      text: trimmed
    });
    await this.#parts.conversation.send({
      prompt: this.#parts.prompts.followUp({
        text: trimmed,
        step
      })
    });
  }

  cancel() {
    this.#parts.conversation.cancel();
    this.#parts.store.update(snapshot => ({
      ...snapshot,
      isBusy: false,
      progress: undefined,
      streamingText: ""
    }));
  }

  next() {
    this.#parts.store.update(snapshot =>
      moveBy({
        snapshot,
        delta: 1
      })
    );
  }

  previous() {
    this.#parts.store.update(snapshot =>
      moveBy({
        snapshot,
        delta: -1
      })
    );
  }

  goTo(cursor: StepCursor) {
    this.#parts.store.update(snapshot =>
      moveTo({
        snapshot,
        target: cursor
      })
    );
  }

  /** Forgets the conversation; the next question starts a new agent session. */
  reset() {
    this.#parts.conversation.forget();
    this.#parts.store.clearTurns();
  }

  async openChat(id: ChatId) {
    const chat = this.#parts.history.find(id);
    if (chat === undefined) {
      return false;
    }

    await this.#parts.chooseAgent(chat.agent);
    this.#parts.conversation.resume(chat.sessionId);
    this.#parts.store.load({
      id: chat.id,
      turns: chat.turns
    });
    await this.#parts.conversation.refreshAgent();
    return true;
  }

  async refresh() {
    await this.#parts.conversation.refreshAgent();
  }
}
