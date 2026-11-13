import type { ChatId, ChatTurn, Role, TurnId, Walkthrough } from "@ide-code-walkthrough/shared";

import { cleared, EMPTY_SNAPSHOT, loaded, nextTurnNumber, withTurn } from "./snapshot.ts";
import type { SessionSnapshot } from "./snapshot.ts";

export type SessionListener = (snapshot: SessionSnapshot) => void;

/** How the store mints ids; the extension supplies shared's brand constructors. */
export interface SessionIds {
  turnId(value: number): TurnId | undefined;
  newChatId(): ChatId;
}

/** Holds the one snapshot, changes it and tells every listener. */
export class SessionStore {
  #snapshot: SessionSnapshot = EMPTY_SNAPSHOT;
  #nextTurn = 0;
  readonly #listeners = new Set<SessionListener>();
  readonly #ids: SessionIds;

  constructor(ids: SessionIds) {
    this.#ids = ids;
  }

  get current() {
    return this.#snapshot;
  }

  subscribe(listener: SessionListener) {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  update(change: (snapshot: SessionSnapshot) => SessionSnapshot) {
    this.#snapshot = change(this.#snapshot);
    for (const listener of this.#listeners) {
      listener(this.#snapshot);
    }
  }

  addTurn({ role, text, walkthrough }: { role: Role; text: string; walkthrough?: Walkthrough | undefined }) {
    const id = this.#ids.turnId(this.#nextTurn);
    if (id === undefined) {
      throw new Error(`Turn number ${this.#nextTurn} is not a valid turn id`);
    }

    const turn: ChatTurn = {
      id,
      role,
      text,
      walkthrough
    };
    this.#nextTurn += 1;
    this.update(snapshot =>
      withTurn({
        snapshot,
        turn,
        fallbackChatId: this.#ids.newChatId()
      })
    );
    return turn;
  }

  load({ id, turns }: { id: ChatId; turns: readonly ChatTurn[] }) {
    this.#nextTurn = nextTurnNumber(turns);
    this.update(snapshot =>
      loaded({
        snapshot,
        id,
        turns
      })
    );
  }

  clearTurns() {
    this.#nextTurn = 0;
    this.update(cleared);
  }
}
