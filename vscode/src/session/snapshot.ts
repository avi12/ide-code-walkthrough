import type { AgentId, ChatId, ChatTurn, StepCursor, TurnId, WalkthroughStep } from "@ide-code-walkthrough/shared";

/** Everything the chat and the editor show, as one immutable value. */
export interface SessionSnapshot {
  readonly turns: readonly ChatTurn[];
  readonly cursor: StepCursor | undefined;
  readonly isBusy: boolean;
  readonly progress: string | undefined;
  readonly streamingText: string;
  readonly agent: AgentId | undefined;
  readonly offeredAgents: readonly AgentId[];
  readonly chatId: ChatId | undefined;
}

export const EMPTY_SNAPSHOT: SessionSnapshot = {
  turns: [],
  cursor: undefined,
  isBusy: false,
  progress: undefined,
  streamingText: "",
  agent: undefined,
  offeredAgents: [],
  chatId: undefined
};

const stepsOf = (snapshot: SessionSnapshot, turn: TurnId): readonly WalkthroughStep[] =>
  snapshot.turns.find(candidate => candidate.id === turn)?.walkthrough?.steps ?? [];

export const currentStep = (snapshot: SessionSnapshot): WalkthroughStep | undefined => {
  const { cursor } = snapshot;
  if (cursor === undefined) {
    return undefined;
  }

  return stepsOf(snapshot, cursor.turn)[cursor.stepIndex];
};

export const stepCount = (snapshot: SessionSnapshot): number =>
  snapshot.cursor === undefined ? 0 : stepsOf(snapshot, snapshot.cursor.turn).length;

/** The snapshot reading `target`, or unchanged when `target` names no step. */
export const moveTo = (snapshot: SessionSnapshot, target: StepCursor): SessionSnapshot => {
  const isInRange =
    Number.isInteger(target.stepIndex) &&
    target.stepIndex >= 0 &&
    target.stepIndex < stepsOf(snapshot, target.turn).length;
  return isInRange
    ? {
        ...snapshot,
        cursor: target
      }
    : snapshot;
};

export const moveBy = (snapshot: SessionSnapshot, delta: number): SessionSnapshot => {
  const { cursor } = snapshot;
  if (cursor === undefined) {
    return snapshot;
  }

  return moveTo(snapshot, {
    turn: cursor.turn,
    stepIndex: cursor.stepIndex + delta
  });
};

export const withTurn = (snapshot: SessionSnapshot, turn: ChatTurn, fallbackChatId: ChatId): SessionSnapshot => ({
  ...snapshot,
  turns: [...snapshot.turns, turn],
  chatId: snapshot.chatId ?? fallbackChatId
});

/** An earlier chat: its turns, at the first step of its last walkthrough. */
export const loaded = (snapshot: SessionSnapshot, id: ChatId, turns: readonly ChatTurn[]): SessionSnapshot => {
  const last = turns.findLast(turn => turn.walkthrough !== undefined);
  return {
    ...snapshot,
    turns,
    cursor:
      last === undefined
        ? undefined
        : {
            turn: last.id,
            stepIndex: 0
          },
    isBusy: false,
    progress: undefined,
    streamingText: "",
    chatId: id
  };
};

export const cleared = (snapshot: SessionSnapshot): SessionSnapshot => ({
  ...snapshot,
  turns: [],
  cursor: undefined,
  isBusy: false,
  progress: undefined,
  streamingText: "",
  chatId: undefined
});

export const nextTurnNumber = (turns: readonly ChatTurn[]): number =>
  turns.reduce((highest, turn) => Math.max(highest, turn.id), -1) + 1;
