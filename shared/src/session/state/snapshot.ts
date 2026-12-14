import type {
  AgentId,
  ChatId,
  ChatTurn,
  StepCursor,
  StepMessage,
  TurnId,
  Walkthrough,
  WalkthroughStep
} from "@/shared/src/index.ts";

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
  /** The step whose question the agent is answering. */
  readonly answering?: StepCursor | undefined;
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

function stepsOf({ snapshot, turn }: { snapshot: SessionSnapshot; turn: TurnId }) {
  return (snapshot.turns.find(candidate => candidate.id === turn)?.walkthrough?.steps ??
    []) satisfies readonly WalkthroughStep[];
}

export function currentStep(snapshot: SessionSnapshot) {
  const { cursor } = snapshot;
  if (cursor === undefined) {
    return undefined;
  }

  return stepsOf({
    snapshot,
    turn: cursor.turn
  })[cursor.stepIndex];
}

export function stepCount(snapshot: SessionSnapshot) {
  return snapshot.cursor === undefined
    ? 0
    : stepsOf({
        snapshot,
        turn: snapshot.cursor.turn
      }).length;
}

/** The snapshot reading `target`, or unchanged when `target` names no step. */
export function moveTo({ snapshot, target }: { snapshot: SessionSnapshot; target: StepCursor }) {
  const isInRange =
    Number.isInteger(target.stepIndex) &&
    target.stepIndex >= 0 &&
    target.stepIndex <
      stepsOf({
        snapshot,
        turn: target.turn
      }).length;
  return (
    isInRange
      ? {
          ...snapshot,
          cursor: target
        }
      : snapshot
  ) satisfies SessionSnapshot;
}

export function moveBy({ snapshot, delta }: { snapshot: SessionSnapshot; delta: number }) {
  const { cursor } = snapshot;
  if (cursor === undefined) {
    return snapshot;
  }

  return moveTo({
    snapshot,
    target: {
      turn: cursor.turn,
      stepIndex: cursor.stepIndex + delta
    }
  });
}

export function withTurn({
  snapshot,
  turn,
  fallbackChatId
}: {
  snapshot: SessionSnapshot;
  turn: ChatTurn;
  fallbackChatId: ChatId;
}) {
  return {
    ...snapshot,
    turns: [...snapshot.turns, turn],
    chatId: snapshot.chatId ?? fallbackChatId
  } satisfies SessionSnapshot;
}

/** An earlier chat: its turns, at `cursor` when it names a step, else at the first step of its last walkthrough. */
export function loaded({
  snapshot,
  id,
  turns,
  cursor
}: {
  snapshot: SessionSnapshot;
  id: ChatId;
  turns: readonly ChatTurn[];
  cursor?: StepCursor | undefined;
}) {
  const last = turns.findLast(turn => turn.walkthrough !== undefined);
  const atStart = {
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
    answering: undefined,
    chatId: id
  } satisfies SessionSnapshot;
  return cursor === undefined
    ? atStart
    : moveTo({
        snapshot: atStart,
        target: cursor
      });
}

/** The snapshot with the walkthrough of turn `turn` swapped for `walkthrough`. */
export function withWalkthrough({
  snapshot,
  turn,
  walkthrough
}: {
  snapshot: SessionSnapshot;
  turn: TurnId;
  walkthrough: Walkthrough;
}) {
  return {
    ...snapshot,
    turns: snapshot.turns.map(candidate =>
      candidate.id === turn
        ? {
            ...candidate,
            walkthrough
          }
        : candidate
    )
  } satisfies SessionSnapshot;
}

export function walkthroughOf({ snapshot, turn }: { snapshot: SessionSnapshot; turn: TurnId }) {
  return snapshot.turns.find(candidate => candidate.id === turn)?.walkthrough;
}

/** The snapshot with `message` added under the step at `target`. */
export function withStepMessage({
  snapshot,
  target,
  message
}: {
  snapshot: SessionSnapshot;
  target: StepCursor;
  message: StepMessage;
}) {
  const walkthrough = walkthroughOf({
    snapshot,
    turn: target.turn
  });
  if (walkthrough === undefined) {
    return snapshot;
  }

  return withWalkthrough({
    snapshot,
    turn: target.turn,
    walkthrough: {
      ...walkthrough,
      steps: walkthrough.steps.map((step, index) =>
        index === target.stepIndex
          ? {
              ...step,
              thread: [...(step.thread ?? []), message]
            }
          : step
      )
    }
  });
}

export function cleared(snapshot: SessionSnapshot) {
  return {
    ...snapshot,
    turns: [],
    cursor: undefined,
    isBusy: false,
    progress: undefined,
    streamingText: "",
    answering: undefined,
    chatId: undefined
  } satisfies SessionSnapshot;
}

export function nextTurnNumber(turns: readonly ChatTurn[]) {
  let highest = -1;
  for (const turn of turns) {
    highest = Math.max(highest, turn.id);
  }
  return highest + 1;
}
