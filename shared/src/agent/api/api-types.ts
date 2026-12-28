import { z } from "zod";

import type { AgentId, Effort } from "@/shared/src/agent-contract.ts";
import { BuiltInAgentId } from "@/shared/src/agent-contract.ts";
import type { ModelId } from "@/shared/src/model.ts";
import { modelId } from "@/shared/src/walkthrough/index.ts";

/** A secret for an API. Never printed into a message: callers scrub it from anything quoting a server. */
export const apiKeySchema = z.string().trim().min(1).brand<"ApiKey">();
export type ApiKey = z.infer<typeof apiKeySchema>;

function isWebAddress(text: string) {
  if (!URL.canParse(text)) {
    return false;
  }

  const url = new URL(text);
  return (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "";
}

/** The root a provider's paths hang off, such as `http://localhost:11434/v1`; always http(s), never a trailing slash. */
export const baseUrlSchema = z
  .string()
  .trim()
  .transform(text => text.replace(/\/+$/, ""))
  .refine(isWebAddress)
  .brand<"BaseUrl">();
export type BaseUrl = z.infer<typeof baseUrlSchema>;

export function apiKeyOrUndefined(text: string | undefined) {
  return apiKeySchema.safeParse(text).data;
}

export function baseUrlOrUndefined(text: string | undefined) {
  return baseUrlSchema.safeParse(text).data;
}

export function baseUrl(text: string) {
  const parsed = baseUrlOrUndefined(text);
  if (parsed === undefined) {
    throw new Error(`Not an http(s) address: ${text}`);
  }

  return parsed;
}

export function resolveUrl({ base, path }: { base: BaseUrl; path: string }) {
  return `${base}/${path.replace(/^\/+/, "")}`;
}

export function originOf(base: BaseUrl) {
  return new URL(base).origin;
}

export const ApiProtocol = {
  ANTHROPIC_MESSAGES: "anthropic-messages",
  OPENAI_CHAT_COMPLETIONS: "openai-chat-completions"
} as const;

export type ApiProtocol = (typeof ApiProtocol)[keyof typeof ApiProtocol];

/** Where an API agent's key comes from, and whether it needs one. */
export const ApiAccess = {
  KEY_REQUIRED: "key-required",
  KEY_OPTIONAL: "key-optional"
} as const;

export type ApiAccess = (typeof ApiAccess)[keyof typeof ApiAccess];

/** The agents that are API providers; each is one `AgentId`. */
export type ApiProviderId = Extract<
  AgentId,
  | "anthropic-api"
  | "openai-api"
  | "gemini-api"
  | "meta-api"
  | "xai-api"
  | "mistral-api"
  | "deepseek-api"
  | "groq-api"
  | "openrouter-api"
  | "ollama"
  | "lm-studio"
  | "openai-compatible"
>;

export interface ApiProvider {
  readonly id: ApiProviderId;
  readonly displayName: string;
  readonly protocol: ApiProtocol;
  readonly access: ApiAccess;
  readonly keyVariable: string | undefined;
  readonly defaultBaseUrl: BaseUrl | undefined;
  /** What to ask for when the user picked no model; undefined where the server's own list decides. */
  readonly defaultModel: ModelId | undefined;
  /** True when the model runs on this machine: nothing leaves it, and it costs nothing per call. */
  readonly isLocal: boolean;
  /** Where to get what it needs: the page that makes an API key, or the local server's download. */
  readonly setupPage: string | undefined;
}

interface HostedSpec {
  readonly id: ApiProviderId;
  readonly displayName: string;
  readonly keyVariable: string;
  readonly address: string;
  readonly model: string;
  /** The page of the provider's console that makes an API key. */
  readonly keysPage: string;
  readonly protocol?: ApiProtocol;
}

function requiredModel(text: string) {
  const model = modelId(text);
  if (model === undefined) {
    throw new Error("A default model cannot be blank");
  }

  return model;
}

function hosted(spec: HostedSpec) {
  return {
    id: spec.id,
    displayName: spec.displayName,
    protocol: spec.protocol ?? ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access: ApiAccess.KEY_REQUIRED,
    keyVariable: spec.keyVariable,
    defaultBaseUrl: baseUrl(spec.address),
    defaultModel: requiredModel(spec.model),
    isLocal: false,
    setupPage: spec.keysPage
  } satisfies ApiProvider;
}

function local({
  id,
  displayName,
  address,
  downloadPage
}: {
  id: ApiProviderId;
  displayName: string;
  address: string;
  downloadPage: string;
}) {
  return {
    id,
    displayName,
    protocol: ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access: ApiAccess.KEY_OPTIONAL,
    keyVariable: undefined,
    defaultBaseUrl: baseUrl(address),
    defaultModel: undefined,
    isLocal: true,
    setupPage: downloadPage
  } satisfies ApiProvider;
}

export const API_PROVIDERS: readonly ApiProvider[] = [
  hosted({
    id: BuiltInAgentId.ANTHROPIC_API,
    displayName: "Anthropic API",
    protocol: ApiProtocol.ANTHROPIC_MESSAGES,
    keyVariable: "ANTHROPIC_API_KEY",
    address: "https://api.anthropic.com",
    model: "claude-sonnet-5-5",
    keysPage: "https://console.anthropic.com/settings/keys"
  }),
  hosted({
    id: BuiltInAgentId.OPENAI_API,
    displayName: "OpenAI API",
    keyVariable: "OPENAI_API_KEY",
    address: "https://api.openai.com/v1",
    model: "gpt-5-mini",
    keysPage: "https://platform.openai.com/api-keys"
  }),
  hosted({
    id: BuiltInAgentId.GEMINI_API,
    displayName: "Gemini API",
    keyVariable: "GEMINI_API_KEY",
    address: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
    keysPage: "https://aistudio.google.com/apikey"
  }),
  hosted({
    id: BuiltInAgentId.META_API,
    displayName: "Meta Llama API",
    keyVariable: "LLAMA_API_KEY",
    address: "https://api.llama.com/compat/v1",
    model: "Llama-3.3-70B-Instruct",
    keysPage: "https://llama.developer.meta.com/api-keys"
  }),
  hosted({
    id: BuiltInAgentId.XAI_API,
    displayName: "xAI API",
    keyVariable: "XAI_API_KEY",
    address: "https://api.x.ai/v1",
    model: "grok-4",
    keysPage: "https://console.x.ai/"
  }),
  hosted({
    id: BuiltInAgentId.MISTRAL_API,
    displayName: "Mistral API",
    keyVariable: "MISTRAL_API_KEY",
    address: "https://api.mistral.ai/v1",
    model: "mistral-large-latest",
    keysPage: "https://console.mistral.ai/api-keys"
  }),
  hosted({
    id: BuiltInAgentId.DEEPSEEK_API,
    displayName: "DeepSeek API",
    keyVariable: "DEEPSEEK_API_KEY",
    address: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    keysPage: "https://platform.deepseek.com/api_keys"
  }),
  hosted({
    id: BuiltInAgentId.GROQ_API,
    displayName: "Groq API",
    keyVariable: "GROQ_API_KEY",
    address: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile",
    keysPage: "https://console.groq.com/keys"
  }),
  hosted({
    id: BuiltInAgentId.OPENROUTER_API,
    displayName: "OpenRouter",
    keyVariable: "OPENROUTER_API_KEY",
    address: "https://openrouter.ai/api/v1",
    model: "openai/gpt-5-mini",
    keysPage: "https://openrouter.ai/settings/keys"
  }),
  local({
    id: BuiltInAgentId.OLLAMA,
    displayName: "Ollama (local)",
    address: "http://localhost:11434/v1",
    downloadPage: "https://ollama.com/download"
  }),
  local({
    id: BuiltInAgentId.LM_STUDIO,
    displayName: "LM Studio (local)",
    address: "http://localhost:1234/v1",
    downloadPage: "https://lmstudio.ai/download"
  }),
  {
    id: BuiltInAgentId.OPENAI_COMPATIBLE,
    displayName: "OpenAI-compatible endpoint",
    protocol: ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    access: ApiAccess.KEY_OPTIONAL,
    keyVariable: "OPENAI_COMPATIBLE_API_KEY",
    defaultBaseUrl: undefined,
    defaultModel: undefined,
    isLocal: false,
    setupPage: undefined
  }
];

/** The providers whose API key the user sets (the local servers need none, except the generic OpenAI-compatible one). */
export const KEY_PROVIDERS = API_PROVIDERS.filter(
  provider => provider.access === ApiAccess.KEY_REQUIRED || provider.id === BuiltInAgentId.OPENAI_COMPATIBLE
);

const BY_ID: ReadonlyMap<string, ApiProvider> = new Map(API_PROVIDERS.map(provider => [provider.id, provider]));

export function apiProviderById(id: string) {
  return BY_ID.get(id);
}

export function requireApiProvider(id: ApiProviderId) {
  const provider = BY_ID.get(id);
  if (provider === undefined) {
    throw new Error(`No API provider ${id}`);
  }

  return provider;
}

/** Everything one API call needs, resolved: the address, the key if any, and what the user picked. */
export interface ApiConfig {
  readonly provider: ApiProvider;
  readonly baseUrl: BaseUrl;
  readonly key: ApiKey | undefined;
  readonly model: ModelId | undefined;
  readonly effort: Effort | undefined;
}

/** Replaces the key wherever a message quotes it: servers sometimes echo it back. */
export function scrubKey({ text, key }: { text: string; key: ApiKey | undefined }) {
  return key === undefined ? text : text.replaceAll(key, "***");
}
