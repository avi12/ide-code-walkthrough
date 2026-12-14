import type { ChatId, ChatTurn, Role, StepCursor, StepMessage, TurnId, Walkthrough } from "@/shared/src/index.ts";

import {
  cleared,
  EMPTY_SNAPSHOT,
  loaded,
  nextTurnNumber,
  withStepMessage,
  withTurn,
  withWalkthrough
} from "./snapshot.ts";
import type { SessionSnapshot } from "./snapshot.ts";

export type SessionListener = (snapshot: SessionSnapshot) => void;

/** How the store mints ids; the extension supplies shared's brand constructors. */
export interface SessionIds {
  turnId(value: number): TurnId | undefined;
  newChatId(): ChatId;
}

/** Holds the one snapshot, changes it and tells every listener. */
export function createSessionStore(ids: SessionIds) {
  let snapshot: SessionSnapshot = EMPTY_SNAPSHOT;
  let nextTurn = 0;
  const listeners = new Set<SessionListener>();

  function update(change: (current: SessionSnapshot) => SessionSnapshot) {
    snapshot = change(snapshot);
    for (const listener of listeners) {
      listener(snapshot);
    }
  }

  return {
    get current() {
      return snapshot;
    },
    subscribe(listener: SessionListener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update,
    addTurn({ role, text, walkthrough }: { role: Role; text: string; walkthrough?: Walkthrough | undefined }) {
      const id = ids.turnId(nextTurn);
      if (id === undefined) {
        throw new Error(`Turn number ${nextTurn} is not a valid turn id`);
      }

      const turn: ChatTurn = {
        id,
        role,
        text,
        walkthrough
      };
      nextTurn += 1;
      update(current =>
        withTurn({
          snapshot: current,
          turn,
          fallbackChatId: ids.newChatId()
        })
      );
      return turn;
    },
    /** Swaps the walkthrough of an existing turn in place; no new turn. */
    replaceWalkthrough({ turn, walkthrough }: { turn: TurnId; walkthrough: Walkthrough }) {
      update(current =>
        withWalkthrough({
          snapshot: current,
          turn,
          walkthrough
        })
      );
    },
    addStepMessage({ target, message }: { target: StepCursor; message: StepMessage }) {
      update(current =>
        withStepMessage({
          snapshot: current,
          target,
          message
        })
      );
    },
    load({ id, turns, cursor }: { id: ChatId; turns: readonly ChatTurn[]; cursor?: StepCursor | undefined }) {
      nextTurn = nextTurnNumber(turns);
      update(current =>
        loaded({
          snapshot: current,
          id,
          turns,
          cursor
        })
      );
    },
    clearTurns() {
      nextTurn = 0;
      update(cleared);
    }
  };
}

/** The session's one store. */
export type SessionStore = ReturnType<typeof createSessionStore>;
