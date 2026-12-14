import { z } from "zod";

import { AgentChoiceKind } from "@/shared/src/agent-contract.ts";
import {
  acceptsEffort,
  DEFAULT_VOICE,
  effortById,
  MAX_RATE_PERCENT,
  MIN_RATE_PERCENT,
  modelId,
  NORMAL_RATE,
  parseAgentId,
  ratePercent,
  textOf,
  voiceName
} from "@/shared/src/index.ts";
import type { AgentChoice, AgentId, Effort, ModelId, RatePercent } from "@/shared/src/index.ts";
import type { InheritedChoice } from "@/shared/src/node/pade/types.ts";

import { AUTO_AGENT_ID, CONFIG_KEYS, MicMode } from "./settings-vocab.ts";
import type { ConfigReader, ConfigWriter, WalkthroughSettings } from "./settings-vocab.ts";

export {
  AUTO_AGENT_ID,
  CONFIG_KEYS,
  CONFIG_SECTION,
  type ConfigKey,
  type ConfigReader,
  type ConfigWriter,
  MIC_MODES,
  MicMode,
  type NarrationSettings,
  type WalkthroughSettings
} from "./settings-vocab.ts";

/** A stored map; anything else reads as an empty one. */
const storedMapSchema = z.looseObject({}).catch({});

/** Anything else reads as voice typing: the retired Gemini Live mode, and `windowsVoiceTyping`, its old name. */
const micModeSchema = z.enum(MicMode).catch(MicMode.VOICE_TYPING);

const rateSchema = z.number();

function flagOf({ value, isFallback }: { value: unknown; isFallback: boolean }) {
  return z.boolean().catch(isFallback).parse(value);
}

function entryOf({ value, key }: { value: unknown; key: string }) {
  return textOf(storedMapSchema.parse(value)[key]);
}

export function agentById(id: string | undefined) {
  return parseAgentId(id);
}

export function agentChoiceById(id: string | undefined) {
  const agent = agentById(id);
  return (
    agent === undefined
      ? { kind: AgentChoiceKind.AUTO }
      : {
          kind: AgentChoiceKind.FIXED,
          agent
        }
  ) satisfies AgentChoice;
}

export function agentChoiceId(choice: AgentChoice) {
  return choice.kind === AgentChoiceKind.AUTO ? AUTO_AGENT_ID : choice.agent;
}

export function clampRate(value: unknown) {
  const rate = rateSchema.safeParse(value);
  if (!rate.success) {
    return NORMAL_RATE;
  }

  const clamped = Math.min(MAX_RATE_PERCENT, Math.max(MIN_RATE_PERCENT, Math.round(rate.data)));
  return (ratePercent(clamped) ?? NORMAL_RATE) satisfies RatePercent;
}

function baseUrlOf(value: unknown) {
  const text = textOf(value)?.trim();
  if (text === undefined || text === "") {
    return undefined;
  }

  return URL.canParse(text) ? text : undefined;
}

export function readSettings(reader: ConfigReader) {
  const models = reader.get(CONFIG_KEYS.MODELS);
  const efforts = reader.get(CONFIG_KEYS.EFFORTS);
  const baseUrls = reader.get(CONFIG_KEYS.BASE_URLS);
  return {
    agent: agentChoiceById(textOf(reader.get(CONFIG_KEYS.AGENT))),
    narration: {
      isEnabled: flagOf({
        value: reader.get(CONFIG_KEYS.NARRATION_ENABLED),
        isFallback: true
      }),
      isAutoPlay: flagOf({
        value: reader.get(CONFIG_KEYS.NARRATION_AUTO_PLAY),
        isFallback: false
      }),
      voice: voiceName(textOf(reader.get(CONFIG_KEYS.NARRATION_VOICE))) ?? DEFAULT_VOICE,
      rate: clampRate(reader.get(CONFIG_KEYS.NARRATION_RATE))
    },
    micMode: micModeSchema.parse(reader.get(CONFIG_KEYS.MIC_MODE)),
    isPadeReplyEnabled: flagOf({
      value: reader.get(CONFIG_KEYS.PADE_REPLY_ENABLED),
      isFallback: true
    }),
    isAutoRegenerate: flagOf({
      value: reader.get(CONFIG_KEYS.AUTO_REGENERATE),
      isFallback: false
    }),
    model(agent) {
      const text = entryOf({
        value: models,
        key: agent
      })?.trim();
      return text === undefined || text === "" ? undefined : modelId(text);
    },
    effort(agent) {
      const effort = effortById(
        entryOf({
          value: efforts,
          key: agent
        })
      );
      const isSupportedEffort =
        effort !== undefined &&
        acceptsEffort({
          agent,
          effort
        });
      return isSupportedEffort ? effort : undefined;
    },
    baseUrl: agent =>
      baseUrlOf(
        entryOf({
          value: baseUrls,
          key: agent
        })
      )
  } satisfies WalkthroughSettings;
}

/** The map stored under `key` with `agent` set to `value`, or removed when `value` is undefined. */
export function withEntry({ current, agent, value }: { current: unknown; agent: AgentId; value: string | undefined }) {
  const entries = Object.entries(storedMapSchema.parse(current)).flatMap(([key, entry]) => {
    const isOtherAgentModel = typeof entry === "string" && key !== agent;
    return isOtherAgentModel ? [[key, entry] as const] : [];
  });
  return Object.fromEntries(value === undefined ? entries : [...entries, [agent, value] as const]);
}

/** `settings` answering with what the PADE session uses, where it says. */
export function inheritFrom({
  settings,
  inherited
}: {
  settings: WalkthroughSettings;
  inherited: InheritedChoice | undefined;
}) {
  if (inherited === undefined) {
    return settings;
  }

  const { agent, model, effort } = inherited;
  return {
    ...settings,
    agent: {
      kind: AgentChoiceKind.FIXED,
      agent
    },
    model(asked) {
      const isInheritedModel = asked === agent && model !== undefined;
      return isInheritedModel ? model : settings.model(asked);
    },
    effort(asked) {
      const isInheritedEffort =
        asked === agent &&
        effort !== undefined &&
        acceptsEffort({
          agent: asked,
          effort
        });
      return isInheritedEffort ? effort : settings.effort(asked);
    }
  } satisfies WalkthroughSettings;
}

export async function chooseModel({
  reader,
  writer,
  agent,
  model
}: {
  reader: ConfigReader;
  writer: ConfigWriter;
  agent: AgentId;
  model: ModelId | undefined;
}) {
  await writer.update(
    CONFIG_KEYS.MODELS,
    withEntry({
      current: reader.get(CONFIG_KEYS.MODELS),
      agent,
      value: model
    })
  );
}

export async function chooseEffort({
  reader,
  writer,
  agent,
  effort
}: {
  reader: ConfigReader;
  writer: ConfigWriter;
  agent: AgentId;
  effort: Effort | undefined;
}) {
  await writer.update(
    CONFIG_KEYS.EFFORTS,
    withEntry({
      current: reader.get(CONFIG_KEYS.EFFORTS),
      agent,
      value: effort
    })
  );
}

function stepChoiceOf(reader: ConfigReader) {
  return storedMapSchema.parse(reader.get(CONFIG_KEYS.STEP_CHOICE));
}

/**
 * `settings` as questions about a step use them: with the step's own agent, models and efforts where it has them, and
 * the chat's elsewhere. A blank entry is the step's pick of the agent's default.
 */
export function stepSettingsOf({ settings, reader }: { settings: WalkthroughSettings; reader: ConfigReader }) {
  const { agent, models, efforts } = stepChoiceOf(reader);
  const own = textOf(agent);
  return {
    ...settings,
    agent: own === undefined ? settings.agent : agentChoiceById(own),
    model(asked) {
      const text = entryOf({
        value: models,
        key: asked
      });
      if (text === undefined) {
        return settings.model(asked);
      }

      return text === "" ? undefined : modelId(text);
    },
    effort(asked) {
      const text = entryOf({
        value: efforts,
        key: asked
      });
      if (text === undefined) {
        return settings.effort(asked);
      }

      const effort = effortById(text);
      const isSupportedEffort =
        effort !== undefined &&
        acceptsEffort({
          agent: asked,
          effort
        });
      return isSupportedEffort ? effort : undefined;
    }
  } satisfies WalkthroughSettings;
}

export async function chooseStepModel({
  reader,
  writer,
  choice,
  model
}: {
  reader: ConfigReader;
  writer: ConfigWriter;
  choice: AgentChoice;
  model: ModelId | undefined;
}) {
  const stored = stepChoiceOf(reader);
  const models =
    choice.kind === AgentChoiceKind.FIXED
      ? withEntry({
          current: stored["models"],
          agent: choice.agent,
          value: model ?? ""
        })
      : stored["models"];
  await writer.update(CONFIG_KEYS.STEP_CHOICE, {
    ...stored,
    agent: agentChoiceId(choice),
    models
  });
}

export async function chooseStepEffort({
  reader,
  writer,
  agent,
  effort
}: {
  reader: ConfigReader;
  writer: ConfigWriter;
  agent: AgentId;
  effort: Effort | undefined;
}) {
  const stored = stepChoiceOf(reader);
  await writer.update(CONFIG_KEYS.STEP_CHOICE, {
    ...stored,
    efforts: withEntry({
      current: stored["efforts"],
      agent,
      value: effort ?? ""
    })
  });
}
