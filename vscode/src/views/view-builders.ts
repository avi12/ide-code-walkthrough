import type {
  AgentChoice,
  AgentId,
  ChatTurn,
  Effort,
  ModelId,
  Walkthrough,
  WalkthroughStep
} from "@ide-code-walkthrough/shared";
import type {
  AreaView,
  ChatView,
  EffortView,
  ModelOption,
  ModelView,
  RecentView,
  StepLinkView,
  StepView,
  TurnView,
  VoiceView,
  WalkthroughView
} from "@ide-code-walkthrough/shared/protocol";
import {
  agentId,
  AUTO_AGENT_ID,
  DEFAULT_EFFORT_ID,
  effortId,
  epochMilliseconds,
  stepKey
} from "@ide-code-walkthrough/shared/protocol";

import { NO_PADE_ROUTING } from "@/vscode/src/pade/reply-routing.ts";
import type { ReplyRouting } from "@/vscode/src/pade/reply-routing.ts";
import type { SessionSnapshot } from "@/vscode/src/session/snapshot.ts";
import { currentStep, stepCount } from "@/vscode/src/session/snapshot.ts";

/** What the views need to know about agents, which only the composition root can look up. */
export interface AgentCatalog {
  displayName(agent: AgentId): string;
  modelSuggestions(agent: AgentId): readonly ModelId[];
  supportedEfforts(agent: AgentId): readonly Effort[];
  effortLabel(effort: Effort): string;
  areaOf(step: WalkthroughStep): AreaView | null;
}

export interface RecentSummary {
  readonly id: RecentView["id"];
  readonly title: string;
  readonly updatedAt: number;
  readonly agent: AgentId | undefined;
}

export interface ChatChoices {
  readonly choice: AgentChoice;
  readonly modelOf: (agent: AgentId) => ModelId | undefined;
  readonly effortOf: (agent: AgentId) => Effort | undefined;
  readonly recents: readonly RecentSummary[];
  readonly isMicEnabled: boolean;
  /** Where replies go; absent means the extension's own chat. */
  readonly reply?: ReplyRouting;
  /** The voice conversation; absent means none. */
  readonly voice?: VoiceView;
}

const NO_MODEL = "" as const;
const AUTO_OPTION: ModelOption = {
  agent: AUTO_AGENT_ID,
  agentName: "Auto",
  model: NO_MODEL
};

export function locationOf(step: WalkthroughStep) {
  return `${step.file}:${step.lines.start}-${step.lines.end}`;
}

function modelViewOf({
  snapshot,
  choices,
  catalog
}: {
  snapshot: SessionSnapshot;
  choices: ChatChoices;
  catalog: AgentCatalog;
}) {
  const resolved = snapshot.agent;
  if (resolved === undefined) {
    return null;
  }

  const options = [
    AUTO_OPTION,
    ...snapshot.offeredAgents.flatMap(agent =>
      [NO_MODEL, ...catalog.modelSuggestions(agent)].map(
        model =>
          ({
            agent: agentId(agent),
            agentName: catalog.displayName(agent),
            model
          }) satisfies ModelOption
      )
    )
  ];
  const current: ModelOption =
    choices.choice.kind === "auto"
      ? AUTO_OPTION
      : {
          agent: agentId(resolved),
          agentName: catalog.displayName(resolved),
          model: choices.modelOf(resolved) ?? NO_MODEL
        };
  const isListed = options.some(option => option.agent === current.agent && option.model === current.model);
  return {
    current,
    options: isListed ? options : [...options, current]
  } satisfies ModelView | null;
}

function effortViewOf({
  agent,
  chosen,
  catalog
}: {
  agent: AgentId | undefined;
  chosen: Effort | undefined;
  catalog: AgentCatalog;
}) {
  const levels = agent === undefined ? [] : catalog.supportedEfforts(agent);
  if (levels.length === 0) {
    return null;
  }

  return {
    current: chosen === undefined ? DEFAULT_EFFORT_ID : effortId(chosen),
    levels: levels.map(level => ({
      id: effortId(level),
      label: catalog.effortLabel(level)
    }))
  } satisfies EffortView | null;
}

function stepLinkOf({ step, catalog }: { step: WalkthroughStep; catalog: AgentCatalog }) {
  return {
    title: step.title,
    location: locationOf(step),
    area: catalog.areaOf(step)
  } satisfies StepLinkView;
}

function walkthroughViewOf({ walkthrough, catalog }: { walkthrough: Walkthrough; catalog: AgentCatalog }) {
  return {
    title: walkthrough.title,
    summary: walkthrough.summary,
    steps: walkthrough.steps.map(step =>
      stepLinkOf({
        step,
        catalog
      })
    )
  } satisfies WalkthroughView;
}

function turnViewOf({ turn, catalog }: { turn: ChatTurn; catalog: AgentCatalog }) {
  return {
    id: turn.id,
    role: turn.role,
    text: turn.text,
    walkthrough:
      turn.walkthrough === undefined
        ? null
        : walkthroughViewOf({
            walkthrough: turn.walkthrough,
            catalog
          })
  } satisfies TurnView;
}

export function chatViewOf({
  snapshot,
  choices,
  catalog
}: {
  snapshot: SessionSnapshot;
  choices: ChatChoices;
  catalog: AgentCatalog;
}) {
  return {
    turns: snapshot.turns.map(turn =>
      turnViewOf({
        turn,
        catalog
      })
    ),
    cursor: snapshot.cursor ?? null,
    stepCount: stepCount(snapshot),
    currentStepTitle: currentStep(snapshot)?.title ?? null,
    isBusy: snapshot.isBusy,
    progress: snapshot.progress ?? null,
    streamingText: snapshot.streamingText,
    agentName: snapshot.agent === undefined ? null : catalog.displayName(snapshot.agent),
    model: modelViewOf({
      snapshot,
      choices,
      catalog
    }),
    effort: effortViewOf({
      agent: snapshot.agent,
      chosen: snapshot.agent === undefined ? undefined : choices.effortOf(snapshot.agent),
      catalog
    }),
    recents: choices.recents.map(recent => ({
      id: recent.id,
      title: recent.title,
      updatedAt: epochMilliseconds(recent.updatedAt),
      agentName: recent.agent === undefined ? null : catalog.displayName(recent.agent)
    })),
    canReplyToPade: (choices.reply ?? NO_PADE_ROUTING).canReplyToPade,
    replyTarget: (choices.reply ?? NO_PADE_ROUTING).chosen,
    isMicEnabled: choices.isMicEnabled,
    voice: choices.voice ?? {
      isLive: false,
      state: "IDLE",
      captions: [],
      error: null
    }
  } satisfies ChatView;
}

export interface NarrationOptions {
  readonly isEnabled: boolean;
  readonly isAutoPlay: boolean;
}

/** Names the step on screen so late narration for an earlier step can be dropped. */
export function stepKeyOf(snapshot: SessionSnapshot) {
  const { cursor } = snapshot;
  const step = currentStep(snapshot);
  if (cursor === undefined || step === undefined) {
    return undefined;
  }

  return stepKey(`${cursor.turn}:${cursor.stepIndex}:${locationOf(step)}`);
}

export function stepViewOf({
  snapshot,
  narration,
  catalog,
  reply = NO_PADE_ROUTING
}: {
  snapshot: SessionSnapshot;
  narration: NarrationOptions;
  catalog: AgentCatalog;
  reply?: ReplyRouting;
}) {
  const step = currentStep(snapshot);
  const key = stepKeyOf(snapshot);
  if (step === undefined || key === undefined || snapshot.cursor === undefined) {
    return undefined;
  }

  return {
    key,
    title: step.title,
    explanation: step.explanation,
    mermaid: step.mermaid ?? null,
    location: locationOf(step),
    area: catalog.areaOf(step),
    index: snapshot.cursor.stepIndex,
    count: stepCount(snapshot),
    isNarrationEnabled: narration.isEnabled,
    isAutoPlay: narration.isAutoPlay,
    canReplyToPade: reply.canReplyToPade,
    replyTarget: reply.chosen
  } satisfies StepView | undefined;
}
