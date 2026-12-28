import { AgentEventType } from "@/shared/src/agent-contract.ts";
import { startResumableRun } from "@/shared/src/agent/resume/resumable-run.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { spliceSteps } from "@/shared/src/index.ts";
import type {
  AgentChoice,
  AgentEvent,
  AgentId,
  AgentRun,
  SessionId,
  StepCursor,
  TurnId,
  Walkthrough
} from "@/shared/src/index.ts";
import { Role } from "@/shared/src/model.ts";
import type { SessionStore } from "@/shared/src/session/state/session-store.ts";
import { walkthroughOf } from "@/shared/src/session/state/snapshot.ts";
import type { SessionSnapshot } from "@/shared/src/session/state/snapshot.ts";
import type { WalkthroughSettings } from "@/shared/src/settings/index.ts";

import type { AgentDirectory, AnswerParser } from "./agent-ports.ts";
import { createRunRelay, isOwnRelay, isRunHandover, type RunRelay } from "./run-relay.ts";
import type { RunHandover } from "./run-relay.ts";

export function noAgentMessage() {
  return translate("no_agent");
}
export function noFolderMessage() {
  return translate("no_folder");
}

export const AnswerTargetKind = {
  RELOAD: "reload",
  THREAD: "thread"
} as const;

/** Where an answer goes instead of becoming a turn of its own. */
export type AnswerTarget =
  /** Replaces the steps of a walkthrough turn from `fromIndex` on; `isInPlace` leaves the user on their step. */
  | {
      readonly kind: typeof AnswerTargetKind.RELOAD;
      readonly turn: TurnId;
      readonly fromIndex: number;
      readonly isInPlace: boolean;
    }
  /** Joins the conversation under a step. */
  | {
      readonly kind: typeof AnswerTargetKind.THREAD;
      readonly step: StepCursor;
    };

/** An answer that has just gone into the store. */
export interface Answered {
  readonly snapshot: SessionSnapshot;
  /** The agent session to continue it with. */
  readonly sessionId: SessionId | undefined;
  /** When the agent was asked, in milliseconds since the epoch: a file changed since then may have been read before. */
  readonly askedAt: number;
  /** Where the steps it replaced start; undefined for an answer that replaced none. */
  readonly rewritten:
    | {
        readonly turn: TurnId;
        readonly fromIndex: number;
      }
    | undefined;
}

export interface ConversationDeps {
  readonly store: SessionStore;
  readonly projectRoot: string | undefined;
  readonly directory: AgentDirectory;
  readonly parser: AnswerParser;
  readonly settings: () => WalkthroughSettings;
  /** What questions about a step are asked with; absent means the same as the chat's. */
  readonly stepSettings?: () => WalkthroughSettings;
  /** Called once an answer is in the store. */
  readonly onAnswered: (answered: Answered) => void;
}

/** Runs the agent one prompt at a time and folds its events into the store. Only the newest run may write. */
export function createAgentConversation(deps: ConversationDeps) {
  let ownSessionId: SessionId | undefined;
  /** The agent that owns the session; undefined for a reopened chat, whose agent is the chosen one. */
  let sessionAgent: AgentId | undefined;
  let activeRun: AgentRun | undefined;
  let generation = 0;
  let target: AnswerTarget | undefined;
  let activeRelay: RunRelay | undefined;
  let askedAt = 0;

  async function send({ prompt, into }: { prompt: string; into?: AnswerTarget }) {
    const { store, projectRoot, settings } = deps;
    if (projectRoot === undefined) {
      store.addTurn({
        role: Role.AGENT,
        text: noFolderMessage()
      });
      return;
    }

    const isAboutStep = into?.kind === AnswerTargetKind.THREAD;
    const current = isAboutStep ? (deps.stepSettings ?? settings)() : settings();
    // A step's own agent answers it without becoming the chat's
    const backend = isAboutStep ? await deps.directory.resolve(current.agent) : await resolveAgent(current.agent);
    if (backend === undefined) {
      store.addTurn({
        role: Role.AGENT,
        text: noAgentMessage()
      });
      return;
    }

    cancel();
    target = into;
    // Another agent cannot resume this one's session
    const isOtherAgent = sessionAgent !== undefined && sessionAgent !== backend.agent;
    if (isOtherAgent) {
      ownSessionId = undefined;
    }

    sessionAgent = backend.agent;
    generation += 1;
    const runGeneration = generation;
    store.update(snapshot => ({
      ...snapshot,
      isBusy: true,
      progress: translate("asking_agent", backend.agent),
      streamingText: "",
      answering: into?.kind === AnswerTargetKind.THREAD ? into.step : undefined
    }));
    const relay = createRunRelay();
    relay.attach(event => {
      onEvent({
        event,
        runGeneration
      });
    });
    activeRelay = relay;
    askedAt = Date.now();
    activeRun = startResumableRun({
      backend,
      request: {
        projectRoot,
        prompt,
        resumeSessionId: ownSessionId,
        model: current.model(backend.agent),
        effort: current.effort(backend.agent)
      },
      onEvent: relay.push
    });
  }

  /** Lets go of the running answer without stopping it, for the next version of the extension; undefined when idle. */
  function handOver() {
    const run = activeRun;
    const relay = activeRelay;
    if (run === undefined || relay === undefined) {
      return undefined;
    }

    relay.detach();
    activeRun = undefined;
    return {
      run,
      relay,
      into: target,
      askedAt
    } satisfies RunHandover<AnswerTarget> | undefined;
  }

  /** A relay of an earlier version's class, behind one of this version's, so it can be handed on again. */
  function adoptedRelay(earlier: RunHandover<AnswerTarget>["relay"]) {
    const relay = createRunRelay();
    earlier.attach(relay.push);
    return relay;
  }

  /** Listens to an answer an earlier version was getting; false when `value` is none. */
  function adopt(value: unknown) {
    if (!isRunHandover<AnswerTarget>(value)) {
      return false;
    }

    cancel();
    activeRun = value.run;
    activeRelay = isOwnRelay(value.relay) ? value.relay : adoptedRelay(value.relay);
    target = value.into;
    askedAt = value.askedAt ?? Date.now();
    const runGeneration = generation;
    activeRelay.attach(event => {
      onEvent({
        event,
        runGeneration
      });
    });
    return true;
  }

  /** Works out which agent the next prompt goes to, so the chat can offer its models. */
  async function refreshAgent() {
    await resolveAgent(deps.settings().agent);
  }

  /** Continues an earlier chat's agent session (undefined starts a new one) on the next prompt. */
  function resume(sessionId: SessionId | undefined) {
    cancel();
    ownSessionId = sessionId;
    sessionAgent = undefined;
    generation += 1;
  }

  function cancel() {
    activeRun?.cancel();
    activeRun = undefined;
    generation += 1;
  }

  /** Forgets the conversation; the next prompt starts a new agent session. */
  function forget() {
    cancel();
    ownSessionId = undefined;
  }

  async function resolveAgent(choice: AgentChoice) {
    const { directory, store } = deps;
    const [backend, offeredAgents] = await Promise.all([directory.resolve(choice), directory.offered()]);
    store.update(snapshot => ({
      ...snapshot,
      agent: backend?.agent,
      offeredAgents
    }));
    return backend;
  }

  function onEvent({ event, runGeneration }: { event: AgentEvent; runGeneration: number }) {
    const isStale = runGeneration !== generation;
    if (isStale) {
      return;
    }

    const { store } = deps;
    switch (event.type) {
      case AgentEventType.SESSION:
        ownSessionId = event.sessionId;

        return;
      case AgentEventType.PROGRESS:
        store.update(snapshot => ({
          ...snapshot,
          progress: event.text
        }));
        return;
      case AgentEventType.DELTA:
        store.update(snapshot => ({
          ...snapshot,
          streamingText: snapshot.streamingText + event.text
        }));
        return;
      case AgentEventType.FAILED:
        finish(translate("agent_failed", event.message));
        return;
      case AgentEventType.FINISHED:
        if (event.sessionId !== undefined) {
          ownSessionId = event.sessionId;
        }

        finish(event.text);
        return;
    }
  }

  function finish(agentText: string) {
    const { store, parser } = deps;
    activeRun = undefined;
    store.update(snapshot => ({
      ...snapshot,
      isBusy: false,
      progress: undefined,
      streamingText: "",
      answering: undefined
    }));
    const answer = parser.parse(agentText);
    const into = target;
    target = undefined;

    if (into?.kind === AnswerTargetKind.THREAD) {
      store.addStepMessage({
        target: into.step,
        message: {
          role: Role.AGENT,
          text: answer.prose
        }
      });
      reportAnswer();
      return;
    }

    if (
      into !== undefined &&
      spliceAnswer({
        reload: into,
        replacement: answer.walkthrough
      })
    ) {
      reportAnswer(into);
      return;
    }

    const turn = store.addTurn({
      role: Role.AGENT,
      text: answer.prose,
      walkthrough: answer.walkthrough
    });
    const hasSteps = (answer.walkthrough?.steps.length ?? 0) > 0;
    if (hasSteps) {
      store.update(snapshot => ({
        ...snapshot,
        cursor: {
          turn: turn.id,
          stepIndex: 0
        }
      }));
    }

    reportAnswer();
  }

  function reportAnswer(rewritten?: Answered["rewritten"]) {
    deps.onAnswered({
      snapshot: deps.store.current,
      sessionId: ownSessionId,
      askedAt,
      rewritten
    });
  }

  /** Puts `replacement` into the walkthrough in place and keeps the cursor on the first replaced step. */
  function spliceAnswer({
    reload,
    replacement
  }: {
    reload: Extract<AnswerTarget, { kind: typeof AnswerTargetKind.RELOAD }>;
    replacement: Walkthrough | null | undefined;
  }) {
    const { store } = deps;
    const walkthrough = walkthroughOf({
      snapshot: store.current,
      turn: reload.turn
    });
    if (walkthrough === undefined || !replacement?.steps.length) {
      return false;
    }

    store.replaceWalkthrough({
      turn: reload.turn,
      walkthrough: spliceSteps({
        walkthrough,
        fromIndex: reload.fromIndex,
        replacement: replacement.steps,
        heading: replacement
      })
    });
    const stepCount = reload.fromIndex + replacement.steps.length;
    store.update(snapshot => {
      const { cursor } = snapshot;
      const canStay =
        reload.isInPlace && cursor !== undefined && (cursor.turn !== reload.turn || cursor.stepIndex < stepCount);
      return canStay
        ? snapshot
        : {
            ...snapshot,
            cursor: {
              turn: reload.turn,
              stepIndex: reload.fromIndex
            }
          };
    });
    return true;
  }

  return {
    /** The turn whose stale steps the agent is rewriting without anybody asking by hand; undefined while it is not. */
    get selfRewrittenTurn() {
      const into = target;
      const isRewriting = activeRun !== undefined && into?.kind === AnswerTargetKind.RELOAD && into.isInPlace;
      return isRewriting ? into.turn : undefined;
    },
    /** The agent session the next prompt continues. */
    get sessionId() {
      return ownSessionId;
    },
    send,
    handOver,
    adopt,
    refreshAgent,
    resume,
    cancel,
    forget
  };
}

/** What `createAgentConversation` returns. */
export type AgentConversation = ReturnType<typeof createAgentConversation>;
