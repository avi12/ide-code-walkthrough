import { AgentChoiceKind } from "@/shared/src/agent-contract.ts";
import type {
  AgentChoice,
  AgentId,
  Effort,
  ModelId,
  OutputDevice,
  RatePercent,
  VoiceName
} from "@/shared/src/index.ts";

export const MicMode = {
  /** Our own offline voice typing: the microphone transcribed on the machine (`shared/speech`). */
  VOICE_TYPING: "voiceTyping",
  OFF: "off"
} as const;

export type MicMode = (typeof MicMode)[keyof typeof MicMode];

export const CONFIG_SECTION = "codeWalkthrough";

/** Every key under the `codeWalkthrough` section; the manifest's `contributes.configuration` lists the same set. */
export const CONFIG_KEYS = {
  AGENT: "agent",
  MODELS: "models",
  EFFORTS: "efforts",
  /** The model and effort of questions about a step, once picked apart from the chat's. */
  STEP_CHOICE: "stepChoice",
  BASE_URLS: "baseUrls",
  NARRATION_ENABLED: "narration.enabled",
  NARRATION_AUTO_PLAY: "narration.autoPlay",
  NARRATION_VOICE: "narration.voice",
  NARRATION_RATE: "narration.rate",
  NARRATION_OUTPUT_DEVICE: "narration.outputDevice",
  MIC_MODE: "micMode",
  PADE_REPLY_ENABLED: "padeReply.enabled",
  AUTO_REGENERATE: "walkthrough.autoRegenerate"
} as const;

export type ConfigKey = (typeof CONFIG_KEYS)[keyof typeof CONFIG_KEYS];

export const AUTO_AGENT_ID = AgentChoiceKind.AUTO;

export interface ConfigReader {
  get(key: ConfigKey): unknown;
}

export interface ConfigWriter {
  update(key: ConfigKey, value: unknown): Promise<void>;
}

/** Where the settings are read and changed. */
export interface ConfigStore {
  readonly reader: ConfigReader;
  readonly writer: ConfigWriter;
}

interface NarrationSettings {
  readonly isEnabled: boolean;
  readonly isAutoPlay: boolean;
  readonly voice: VoiceName;
  readonly rate: RatePercent;
  /** What everything read aloud is heard on; undefined for the system's default. */
  readonly outputDevice: OutputDevice | undefined;
}

export interface WalkthroughSettings {
  readonly agent: AgentChoice;
  readonly narration: NarrationSettings;
  readonly micMode: MicMode;
  readonly isPadeReplyEnabled: boolean;
  readonly isAutoRegenerate: boolean;
  model(agent: AgentId): ModelId | undefined;
  effort(agent: AgentId): Effort | undefined;
  baseUrl(agent: AgentId): string | undefined;
}
