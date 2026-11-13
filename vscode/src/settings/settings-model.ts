import { AGENT_IDS } from "@ide-code-walkthrough/shared";
import type { AgentChoice, AgentId, Effort, ModelId, VoiceName } from "@ide-code-walkthrough/shared";
import {
  DEFAULT_VOICE,
  effortById,
  MAX_RATE_PERCENT,
  MIN_RATE_PERCENT,
  modelId,
  NORMAL_RATE,
  ratePercent,
  supportedEfforts,
  voiceName
} from "@ide-code-walkthrough/shared";
import type { RatePercent } from "@ide-code-walkthrough/shared";
import {
  DEFAULT_LIVE_MODEL,
  DEFAULT_LIVE_VOICE,
  liveLanguageById,
  liveModel,
  liveVoice
} from "@ide-code-walkthrough/shared/voice";
import type { LiveLanguageId, LiveModel, LiveVoice } from "@ide-code-walkthrough/shared/voice";

export const MIC_MODES = ["windowsVoiceTyping", "geminiLive", "off"] as const;
export type MicMode = (typeof MIC_MODES)[number];

export const VOICE_ENGINES = ["subscription", "apiKey"] as const;
export type VoiceEngineKind = (typeof VOICE_ENGINES)[number];

export const CONFIG_SECTION = "codeWalkthrough";

/** Every key under the `codeWalkthrough` section; the manifest's `contributes.configuration` lists the same set. */
export const CONFIG_KEYS = {
  AGENT: "agent",
  MODELS: "models",
  EFFORTS: "efforts",
  BASE_URLS: "baseUrls",
  NARRATION_ENABLED: "narration.enabled",
  NARRATION_AUTO_PLAY: "narration.autoPlay",
  NARRATION_VOICE: "narration.voice",
  NARRATION_RATE: "narration.rate",
  MIC_MODE: "micMode",
  PADE_REPLY_ENABLED: "padeReply.enabled",
  VOICE_ENGINE: "voice.engine",
  LIVE_MODEL: "voice.liveModel",
  LIVE_VOICE: "voice.liveVoice",
  LIVE_LANGUAGE: "voice.liveLanguage"
} as const;
export type ConfigKey = (typeof CONFIG_KEYS)[keyof typeof CONFIG_KEYS];

export const AUTO_AGENT_ID = "auto";

export interface ConfigReader {
  get(key: ConfigKey): unknown;
}

export interface ConfigWriter {
  update(key: ConfigKey, value: unknown): Promise<void>;
}

export interface NarrationSettings {
  readonly isEnabled: boolean;
  readonly isAutoPlay: boolean;
  readonly voice: VoiceName;
  readonly rate: RatePercent;
}

export interface LiveSettings {
  readonly engine: VoiceEngineKind;
  readonly model: LiveModel;
  readonly voice: LiveVoice;
  readonly language: LiveLanguageId;
}

export interface WalkthroughSettings {
  readonly agent: AgentChoice;
  readonly narration: NarrationSettings;
  readonly micMode: MicMode;
  readonly isPadeReplyEnabled: boolean;
  readonly live: LiveSettings;
  model(agent: AgentId): ModelId | undefined;
  effort(agent: AgentId): Effort | undefined;
  baseUrl(agent: AgentId): string | undefined;
}

const DEFAULT_ENGINE: VoiceEngineKind = "subscription";

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textOf(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function flagOf({ value, isFallback }: { value: unknown; isFallback: boolean }) {
  return typeof value === "boolean" ? value : isFallback;
}

function oneOf<T extends string>({ options, value, fallback }: { options: readonly T[]; value: unknown; fallback: T }) {
  return (options.find(option => option === value) ?? fallback) satisfies T;
}

function entryOf({ value, key }: { value: unknown; key: string }) {
  return isRecord(value) ? textOf(value[key]) : undefined;
}

export function agentById(id: string | undefined) {
  return AGENT_IDS.find(agent => agent === id);
}

export function agentChoiceById(id: string | undefined) {
  const agent = agentById(id);
  return (
    agent === undefined
      ? { kind: "auto" }
      : {
          kind: "fixed",
          agent
        }
  ) satisfies AgentChoice;
}

export function agentChoiceId(choice: AgentChoice) {
  return choice.kind === "auto" ? AUTO_AGENT_ID : choice.agent;
}

export function clampRate(value: unknown) {
  const isNotFiniteNumber = typeof value !== "number" || !Number.isFinite(value);
  if (isNotFiniteNumber) {
    return NORMAL_RATE;
  }

  const clamped = Math.min(MAX_RATE_PERCENT, Math.max(MIN_RATE_PERCENT, Math.round(value)));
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
    micMode: oneOf({
      options: MIC_MODES,
      value: reader.get(CONFIG_KEYS.MIC_MODE),
      fallback: "windowsVoiceTyping"
    }),
    isPadeReplyEnabled: flagOf({
      value: reader.get(CONFIG_KEYS.PADE_REPLY_ENABLED),
      isFallback: true
    }),
    live: {
      engine: oneOf({
        options: VOICE_ENGINES,
        value: reader.get(CONFIG_KEYS.VOICE_ENGINE),
        fallback: DEFAULT_ENGINE
      }),
      model: liveModel(textOf(reader.get(CONFIG_KEYS.LIVE_MODEL)) ?? "") ?? DEFAULT_LIVE_MODEL,
      voice: liveVoice(textOf(reader.get(CONFIG_KEYS.LIVE_VOICE)) ?? "") ?? DEFAULT_LIVE_VOICE,
      language: liveLanguageById(textOf(reader.get(CONFIG_KEYS.LIVE_LANGUAGE))).id
    },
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
      const isSupportedEffort = effort !== undefined && supportedEfforts(agent).includes(effort);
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
  const entries = Object.entries(isRecord(current) ? current : {}).flatMap(([key, entry]) => {
    const isOtherAgentModel = typeof entry === "string" && key !== agent;
    return isOtherAgentModel ? [[key, entry] as const] : [];
  });
  return Object.fromEntries(value === undefined ? entries : [...entries, [agent, value] as const]);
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
