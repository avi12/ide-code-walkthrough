// What every agent backend (CLI, API, web) speaks, mirroring Kotlin `agent/AgentBackend.kt`.
import { z } from "zod";

import { NetworkLoss } from "@/shared/src/net/network-failure.ts";

import { brand } from "./brand.ts";
import { createGuard, undefinable } from "./guard.ts";
import { modelIdSchema, sessionIdSchema } from "./model.ts";

export const Effort = {
  LOW: "low",
  MEDIUM: "medium",
  HIGH: "high",
  XHIGH: "xhigh",
  MAX: "max"
} as const;
export const effortSchema = z.enum(Effort);
export type Effort = z.infer<typeof effortSchema>;
export const EFFORTS = [Effort.LOW, Effort.MEDIUM, Effort.HIGH, Effort.XHIGH, Effort.MAX] as const;

/** Every built-in agent: the CLIs, then the API agents (ids as in the Kotlin `AgentKind`). */
export const BuiltInAgentId = {
  CLAUDE: "claude",
  CODEX: "codex",
  OPENCODE: "opencode",
  COPILOT: "copilot",
  AGY: "agy",
  GEMINI: "gemini",
  CURSOR_AGENT: "cursor-agent",
  QWEN: "qwen",
  GROK: "grok",
  KIMI: "kimi",
  GOOSE: "goose",
  DROID: "droid",
  KIRO_CLI: "kiro-cli",
  CLINE: "cline",
  VIBE_ACP: "vibe-acp",
  ANTHROPIC_API: "anthropic-api",
  OPENAI_API: "openai-api",
  GEMINI_API: "gemini-api",
  META_API: "meta-api",
  XAI_API: "xai-api",
  MISTRAL_API: "mistral-api",
  DEEPSEEK_API: "deepseek-api",
  GROQ_API: "groq-api",
  OPENROUTER_API: "openrouter-api",
  OLLAMA: "ollama",
  LM_STUDIO: "lm-studio",
  OPENAI_COMPATIBLE: "openai-compatible",
  MICROSOFT_COPILOT: "microsoft-copilot"
} as const;
export const builtInAgentIdSchema = z.enum(BuiltInAgentId);
export type BuiltInAgentId = z.infer<typeof builtInAgentIdSchema>;
export const BUILT_IN_AGENT_IDS = [
  BuiltInAgentId.CLAUDE,
  BuiltInAgentId.CODEX,
  BuiltInAgentId.OPENCODE,
  BuiltInAgentId.COPILOT,
  BuiltInAgentId.AGY,
  BuiltInAgentId.GEMINI,
  BuiltInAgentId.CURSOR_AGENT,
  BuiltInAgentId.QWEN,
  BuiltInAgentId.GROK,
  BuiltInAgentId.KIMI,
  BuiltInAgentId.GOOSE,
  BuiltInAgentId.DROID,
  BuiltInAgentId.KIRO_CLI,
  BuiltInAgentId.CLINE,
  BuiltInAgentId.VIBE_ACP,
  BuiltInAgentId.ANTHROPIC_API,
  BuiltInAgentId.OPENAI_API,
  BuiltInAgentId.GEMINI_API,
  BuiltInAgentId.META_API,
  BuiltInAgentId.XAI_API,
  BuiltInAgentId.MISTRAL_API,
  BuiltInAgentId.DEEPSEEK_API,
  BuiltInAgentId.GROQ_API,
  BuiltInAgentId.OPENROUTER_API,
  BuiltInAgentId.OLLAMA,
  BuiltInAgentId.LM_STUDIO,
  BuiltInAgentId.OPENAI_COMPATIBLE,
  BuiltInAgentId.MICROSOFT_COPILOT
] as const;

/** The key of an entry in `~/.jetbrains/acp.json`; never blank. */
export const acpAgentNameSchema = z.string().trim().min(1).brand<"AcpAgentName">();
export type AcpAgentName = z.infer<typeof acpAgentNameSchema>;

const ACP_PREFIX = "acp:";

/** An Agent Client Protocol agent from the shared config: `acp:` plus its {@link AcpAgentName}. */
export const acpAgentIdSchema = z
  .custom<`${typeof ACP_PREFIX}${string}`>(value => typeof value === "string" && value.startsWith(ACP_PREFIX))
  .brand<"AcpAgentId">();
export type AcpAgentId = z.infer<typeof acpAgentIdSchema>;

const EDITOR_PREFIX = "lm:";

/** The editor's own language models of one vendor (VS Code's Chat models): `lm:` plus the vendor. */
export const editorAgentIdSchema = z
  .custom<`${typeof EDITOR_PREFIX}${string}`>(value => typeof value === "string" && value.startsWith(EDITOR_PREFIX))
  .brand<"EditorAgentId">();
export type EditorAgentId = z.infer<typeof editorAgentIdSchema>;

/** Every agent the extension can ask: the built-in ones, the config's ACP agents, and the editor's model vendors. */
export const agentIdSchema = z.union([builtInAgentIdSchema, acpAgentIdSchema, editorAgentIdSchema]);
export type AgentId = z.infer<typeof agentIdSchema>;

export function editorAgentId(vendor: string) {
  return brand<EditorAgentId>(`${EDITOR_PREFIX}${vendor}`);
}

export const isEditorAgentId = createGuard(editorAgentIdSchema);

/** The vendor behind an `lm:<vendor>` id; undefined for any other agent. */
export function editorVendorOf(agent: AgentId) {
  return isEditorAgentId(agent) ? agent.slice(EDITOR_PREFIX.length) : undefined;
}

export function acpAgentName(value: string) {
  return acpAgentNameSchema.safeParse(value).data;
}

export function acpAgentId(name: AcpAgentName) {
  return brand<AcpAgentId>(`${ACP_PREFIX}${name}`);
}

export const isAcpAgentId = createGuard(acpAgentIdSchema);

/** The config name behind an `acp:<name>` id; undefined for a built-in agent. */
export function acpNameOf(agent: AgentId) {
  return agent.startsWith(ACP_PREFIX) ? acpAgentName(agent.slice(ACP_PREFIX.length)) : undefined;
}

/** The agent with this id: a built-in one, or any `acp:<name>`. */
export function parseAgentId(text: string | undefined) {
  const builtIn = BUILT_IN_AGENT_IDS.find(candidate => candidate === text);
  if (builtIn !== undefined || text === undefined) {
    return builtIn;
  }

  const vendor = text.startsWith(EDITOR_PREFIX) ? text.slice(EDITOR_PREFIX.length).trim() : "";
  if (vendor !== "") {
    return editorAgentId(vendor);
  }

  const name = text.startsWith(ACP_PREFIX) ? acpAgentName(text.slice(ACP_PREFIX.length)) : undefined;
  return name === undefined ? undefined : acpAgentId(name);
}

export const AgentChoiceKind = {
  AUTO: "auto",
  FIXED: "fixed"
} as const;

/** The agent the user picked: one agent, or whichever installed CLI comes first. */
export const agentChoiceSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(AgentChoiceKind.AUTO)
  }),
  z.object({
    kind: z.literal(AgentChoiceKind.FIXED),
    agent: agentIdSchema
  })
]);
export type AgentChoice = Readonly<z.infer<typeof agentChoiceSchema>>;

/** One headless invocation. `resumeSessionId` continues an earlier conversation of the same agent. */
export const agentRequestSchema = z.object({
  projectRoot: z.string(),
  prompt: z.string(),
  resumeSessionId: undefinable(sessionIdSchema),
  model: undefinable(modelIdSchema),
  effort: undefinable(effortSchema)
});
export type AgentRequest = Readonly<z.infer<typeof agentRequestSchema>>;

export const AgentEventType = {
  SESSION: "session",
  PROGRESS: "progress",
  DELTA: "delta",
  FINISHED: "finished",
  FAILED: "failed"
} as const;

export const agentEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal(AgentEventType.SESSION),
    sessionId: sessionIdSchema
  }),
  z.object({
    type: z.literal(AgentEventType.PROGRESS),
    text: z.string()
  }),
  z.object({
    type: z.literal(AgentEventType.DELTA),
    text: z.string()
  }),
  z.object({
    type: z.literal(AgentEventType.FINISHED),
    text: z.string(),
    sessionId: undefinable(sessionIdSchema)
  }),
  z.object({
    type: z.literal(AgentEventType.FAILED),
    message: z.string(),
    /** True when the network cut the run off and it can go on later; absent when the agent only said so in words. */
    isNetwork: z.boolean().optional()
  })
]);
export type AgentEvent = Readonly<z.infer<typeof agentEventSchema>>;

/** One run; exactly one `finished` or `failed` event ends it. */
export interface AgentRun {
  cancel(): void;
}

export interface AgentBackend {
  readonly agent: AgentId;
  start({ request, onEvent }: { request: AgentRequest; onEvent: (event: AgentEvent) => void }): AgentRun;
}

export const ChatReplyType = {
  ANSWERED: "answered",
  FAILED: "failed"
} as const;

/** One message to a chat service that cannot read files (an API): whole prompt in, whole reply out. */
export const chatReplySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal(ChatReplyType.ANSWERED),
    text: z.string(),
    conversation: undefinable(sessionIdSchema)
  }),
  z.object({
    type: z.literal(ChatReplyType.FAILED),
    message: z.string(),
    /** Set when the network failed the message, which is then worth sending again later. */
    network: z.enum(NetworkLoss).optional()
  })
]);
export type ChatReply = Readonly<z.infer<typeof chatReplySchema>>;

export interface ChatTransport {
  ask({ prompt, signal }: { prompt: string; signal: AbortSignal }): Promise<ChatReply>;
}
