import { canRequestChange } from "@/shared/src/chat/wording.ts";
import type {
  AgentChoice,
  AgentId,
  Effort,
  ModelId,
  RecentSummary,
  Walkthrough,
  WalkthroughStep
} from "@/shared/src/index.ts";
import { apiProviderById } from "@/shared/src/index.ts";
import type { Logo } from "@/shared/src/node/model-icons/remote-logos.ts";
import type {
  AreaView,
  ChatView,
  EffortView,
  ModelOption,
  ModelView,
  PadeStatus,
  StaleFromView,
  StepView,
  WalkthroughView
} from "@/shared/src/protocol/index.ts";
import {
  AgentBadge,
  agentId,
  DEFAULT_EFFORT_ID,
  draftKeyOf,
  effortId,
  epochMilliseconds,
  stepKey
} from "@/shared/src/protocol/index.ts";
import type { SessionSnapshot } from "@/shared/src/session/index.ts";
import { currentStep, stepCount } from "@/shared/src/session/index.ts";

/** What the views need to know about agents, which only the composition root can look up. */
export interface AgentCatalog {
  displayName(agent: AgentId): string;
  modelSuggestions(query: { agent: AgentId; baseUrl: string | undefined }): readonly ModelId[];
  modelName(query: { agent: AgentId; model: ModelId }): string;
  /** The name of the model the agent answers with when none is picked; undefined when that cannot be told. */
  defaultModelName(agent: AgentId, baseUrl: string | undefined): string | undefined;
  /** The levels `model` (undefined: the default one) can be asked at. */
  supportedEfforts(agent: AgentId, model?: ModelId): readonly Effort[];
  effortLabel(effort: Effort): string;
  areaOf(step: WalkthroughStep): AreaView | null;
  /** The logo of the model, else of its agent; undefined while it is not downloaded, and where there is none. */
  logoOf?(query: { agent: AgentId; model: ModelId | ""; modelName: string }): Logo | undefined;
}

export interface ChatChoices {
  readonly choice: AgentChoice;
  readonly modelOf: (agent: AgentId) => ModelId | undefined;
  readonly effortOf: (agent: AgentId) => Effort | undefined;
  /** The server address set for an agent, for those whose models are asked of it. */
  readonly baseUrlOf: (agent: AgentId) => string | undefined;
  readonly recents: readonly RecentSummary[];
  readonly isMicEnabled: boolean;
  readonly canAddAgent: boolean;
  readonly canManageModels: boolean;
  readonly isAutoRegenerate: boolean;
  readonly padeStatus: PadeStatus | null;
  /** The earliest step whose code changed; undefined when none did. */
  readonly staleFrom: StaleFromView | undefined;
}

/** What a view is made from. */
interface ViewSource {
  readonly snapshot: SessionSnapshot;
  readonly choices: ChatChoices;
  readonly catalog: AgentCatalog;
}

const NO_MODEL = "" as const;

function locationOf(step: WalkthroughStep) {
  return `${step.file}:${step.lines.start}-${step.lines.end}`;
}

/**
 * `current` among the suggestions that lack it: in place of the one of the same name (an alias and the model it means),
 * so a model shows once, else under its own agent.
 */
function withUnlisted({ options, current }: { options: readonly ModelOption[]; current: ModelOption }) {
  const sameNameIndex = options.findIndex(
    option => option.agent === current.agent && option.modelName === current.modelName
  );
  if (sameNameIndex >= 0) {
    return options.with(sameNameIndex, current);
  }

  return options.toSpliced(options.findLastIndex(option => option.agent === current.agent) + 1, 0, current);
}

function badgeOf(agent: AgentId) {
  const provider = apiProviderById(agent);
  if (provider === undefined) {
    return undefined;
  }

  return provider.isLocal ? AgentBadge.LOCAL : AgentBadge.KEY;
}

function modelViewOf({ snapshot, choices, catalog }: ViewSource) {
  const resolved = snapshot.agent;
  if (resolved === undefined) {
    return null;
  }

  const icons: Record<string, string> = {};

  function optionOf({ agent, model }: { agent: AgentId; model: ModelId | typeof NO_MODEL }) {
    const isAgentRow = model === NO_MODEL;
    const defaultName = isAgentRow ? catalog.defaultModelName(agent, choices.baseUrlOf(agent)) : undefined;
    const modelName = isAgentRow
      ? NO_MODEL
      : catalog.modelName({
          agent,
          model
        });
    const logo = catalog.logoOf?.({
      agent,
      model,
      modelName
    });
    if (logo) {
      icons[logo.id] = logo.dataUrl;
    }

    const badge = isAgentRow ? badgeOf(agent) : undefined;
    return {
      ...(defaultName === undefined ? {} : { defaultName }),
      ...(logo === undefined ? {} : { icon: logo.id }),
      ...(badge === undefined ? {} : { badge }),
      agent: agentId(agent),
      agentName: catalog.displayName(agent),
      model,
      modelName
    } satisfies ModelOption;
  }

  const options = snapshot.offeredAgents.flatMap(agent => {
    const suggestions = catalog.modelSuggestions({
      agent,
      baseUrl: choices.baseUrlOf(agent)
    });
    return [NO_MODEL, ...suggestions].map(model =>
      optionOf({
        agent,
        model
      })
    );
  });
  // With nothing picked yet, this is the agent that will answer: the first installed one
  const current = optionOf({
    agent: resolved,
    model: choices.modelOf(resolved) ?? NO_MODEL
  });
  const isListed = options.some(option => option.agent === current.agent && option.model === current.model);
  return {
    ...(choices.canAddAgent ? { canAddAgent: true } : {}),
    ...(choices.canManageModels ? { canManageModels: true } : {}),
    ...(Object.keys(icons).length > 0 ? { icons } : {}),
    current,
    options: isListed
      ? options
      : withUnlisted({
          options,
          current
        })
  } satisfies ModelView | null;
}

function effortViewOf({ snapshot: { agent }, choices, catalog }: ViewSource) {
  if (agent === undefined) {
    return null;
  }

  const levels = catalog.supportedEfforts(agent, choices.modelOf(agent));
  if (levels.length === 0) {
    return null;
  }

  const chosen = choices.effortOf(agent);
  // A level picked for another model that this one lacks shows as the default
  const isOffered = chosen !== undefined && levels.includes(chosen);
  return {
    current: isOffered ? effortId(chosen) : DEFAULT_EFFORT_ID,
    levels: levels.map(level => ({
      id: effortId(level),
      label: catalog.effortLabel(level)
    }))
  } satisfies EffortView | null;
}

function walkthroughViewOf({ walkthrough, catalog }: { walkthrough: Walkthrough; catalog: AgentCatalog }) {
  return {
    title: walkthrough.title,
    summary: walkthrough.summary,
    steps: walkthrough.steps.map(step => ({
      title: step.title,
      location: locationOf(step),
      area: catalog.areaOf(step)
    }))
  } satisfies WalkthroughView;
}

export function chatViewOf(source: ViewSource) {
  const { snapshot, choices, catalog } = source;
  return {
    turns: snapshot.turns.map(({ id, role, text, walkthrough }) => ({
      id,
      role,
      text,
      walkthrough:
        walkthrough === undefined
          ? null
          : walkthroughViewOf({
              walkthrough,
              catalog
            })
    })),
    cursor: snapshot.cursor ?? null,
    stepCount: stepCount(snapshot),
    currentStepTitle: currentStep(snapshot)?.title ?? null,
    isBusy: snapshot.isBusy,
    progress: snapshot.progress ?? null,
    streamingText: snapshot.streamingText,
    agentName: snapshot.agent === undefined ? null : catalog.displayName(snapshot.agent),
    model: modelViewOf(source),
    effort: effortViewOf(source),
    recents: choices.recents.map(recent => ({
      id: recent.id,
      title: recent.title,
      updatedAt: epochMilliseconds(recent.updatedAt),
      agentName: recent.agent === undefined ? null : catalog.displayName(recent.agent)
    })),
    isAutoRegenerate: choices.isAutoRegenerate,
    padeStatus: choices.padeStatus,
    isMicEnabled: choices.isMicEnabled,
    ...(choices.staleFrom === undefined ? {} : { staleFrom: choices.staleFrom })
  } satisfies ChatView;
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
  narration,
  ...source
}: ViewSource & {
  narration: {
    readonly isEnabled: boolean;
    readonly isAutoPlay: boolean;
  };
}) {
  const { snapshot, choices, catalog } = source;
  const step = currentStep(snapshot);
  const key = stepKeyOf(snapshot);
  if (step === undefined || key === undefined || snapshot.cursor === undefined) {
    return undefined;
  }

  const { turn, stepIndex } = snapshot.cursor;
  const isAnswering = snapshot.answering?.turn === turn && snapshot.answering.stepIndex === stepIndex;
  const { staleFrom } = choices;
  const isStale = staleFrom?.turn === turn && staleFrom.step === stepIndex;
  return {
    key,
    draft: draftKeyOf({
      chatId: snapshot.chatId,
      key,
      reliesOn: step.reliesOn
    }),
    title: step.title,
    explanation: step.explanation,
    mermaid: step.mermaid ?? null,
    location: locationOf(step),
    area: catalog.areaOf(step),
    index: stepIndex,
    count: stepCount(snapshot),
    isNarrationEnabled: narration.isEnabled,
    isAutoPlay: narration.isAutoPlay,
    thread: step.thread ?? [],
    progress: isAnswering ? (snapshot.progress ?? null) : null,
    model: modelViewOf(source),
    effort: effortViewOf(source),
    canRequestChange: canRequestChange(choices.padeStatus),
    ...(isStale ? { staleFrom } : {})
  } satisfies StepView | undefined;
}
