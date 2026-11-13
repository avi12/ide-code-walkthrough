import type { AgentId, Effort } from "@/shared/src/agent-contract.ts";
import type { Brand } from "@/shared/src/brand.ts";
import type { ModelId } from "@/shared/src/model.ts";
import { modelId } from "@/shared/src/walkthrough/index.ts";

/** A secret for an API. Never printed into a message: callers scrub it from anything quoting a server. */
export type ApiKey = Brand<string, "ApiKey">;

/** The root a provider's paths hang off, such as `http://localhost:11434/v1`; always http(s), never a trailing slash. */
export type BaseUrl = Brand<string, "BaseUrl">;

export function apiKeyOrUndefined(text: string | undefined): ApiKey | undefined {
  const trimmed = text?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : (trimmed as ApiKey);
}

export function baseUrlOrUndefined(text: string | undefined): BaseUrl | undefined {
  const trimmed = text?.trim().replace(/\/+$/, "");
  if (trimmed === undefined || !URL.canParse(trimmed)) {
    return undefined;
  }
  const url = new URL(trimmed);
  const isWebAddress = (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "";
  return isWebAddress ? (trimmed as BaseUrl) : undefined;
}

export function baseUrl(text: string): BaseUrl {
  const parsed = baseUrlOrUndefined(text);
  if (parsed === undefined) {
    throw new Error(`Not an http(s) address: ${text}`);
  }
  return parsed;
}

export function resolveUrl(base: BaseUrl, path: string): string {
  return `${base}/${path.replace(/^\/+/, "")}`;
}

export function originOf(base: BaseUrl): string {
  return new URL(base).origin;
}

export type ApiProtocol = "anthropic-messages" | "openai-chat-completions";

/** Where an API agent's key comes from, and whether it needs one. */
export type ApiAccess = "key-required" | "key-optional";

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
}

interface HostedSpec {
  readonly id: ApiProviderId;
  readonly displayName: string;
  readonly keyVariable: string;
  readonly address: string;
  readonly model: string;
  readonly protocol?: ApiProtocol;
}

function requiredModel(text: string): ModelId {
  const model = modelId(text);
  if (model === undefined) {
    throw new Error("A default model cannot be blank");
  }
  return model;
}

function hosted(spec: HostedSpec): ApiProvider {
  return {
    id: spec.id,
    displayName: spec.displayName,
    protocol: spec.protocol ?? "openai-chat-completions",
    access: "key-required",
    keyVariable: spec.keyVariable,
    defaultBaseUrl: baseUrl(spec.address),
    defaultModel: requiredModel(spec.model),
    isLocal: false
  };
}

function local(id: ApiProviderId, displayName: string, address: string): ApiProvider {
  return {
    id,
    displayName,
    protocol: "openai-chat-completions",
    access: "key-optional",
    keyVariable: undefined,
    defaultBaseUrl: baseUrl(address),
    defaultModel: undefined,
    isLocal: true
  };
}

export const API_PROVIDERS: readonly ApiProvider[] = [
  hosted({
    id: "anthropic-api",
    displayName: "Anthropic API",
    protocol: "anthropic-messages",
    keyVariable: "ANTHROPIC_API_KEY",
    address: "https://api.anthropic.com",
    model: "claude-sonnet-5-5"
  }),
  hosted({
    id: "openai-api",
    displayName: "OpenAI API",
    keyVariable: "OPENAI_API_KEY",
    address: "https://api.openai.com/v1",
    model: "gpt-5-mini"
  }),
  hosted({
    id: "gemini-api",
    displayName: "Gemini API",
    keyVariable: "GEMINI_API_KEY",
    address: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash"
  }),
  hosted({
    id: "meta-api",
    displayName: "Meta Llama API",
    keyVariable: "LLAMA_API_KEY",
    address: "https://api.llama.com/compat/v1",
    model: "Llama-3.3-70B-Instruct"
  }),
  hosted({
    id: "xai-api",
    displayName: "xAI API",
    keyVariable: "XAI_API_KEY",
    address: "https://api.x.ai/v1",
    model: "grok-4"
  }),
  hosted({
    id: "mistral-api",
    displayName: "Mistral API",
    keyVariable: "MISTRAL_API_KEY",
    address: "https://api.mistral.ai/v1",
    model: "mistral-large-latest"
  }),
  hosted({
    id: "deepseek-api",
    displayName: "DeepSeek API",
    keyVariable: "DEEPSEEK_API_KEY",
    address: "https://api.deepseek.com/v1",
    model: "deepseek-chat"
  }),
  hosted({
    id: "groq-api",
    displayName: "Groq API",
    keyVariable: "GROQ_API_KEY",
    address: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile"
  }),
  hosted({
    id: "openrouter-api",
    displayName: "OpenRouter",
    keyVariable: "OPENROUTER_API_KEY",
    address: "https://openrouter.ai/api/v1",
    model: "openai/gpt-5-mini"
  }),
  local("ollama", "Ollama (local)", "http://localhost:11434/v1"),
  local("lm-studio", "LM Studio (local)", "http://localhost:1234/v1"),
  {
    id: "openai-compatible",
    displayName: "OpenAI-compatible endpoint",
    protocol: "openai-chat-completions",
    access: "key-optional",
    keyVariable: "OPENAI_COMPATIBLE_API_KEY",
    defaultBaseUrl: undefined,
    defaultModel: undefined,
    isLocal: false
  }
];

const BY_ID: ReadonlyMap<string, ApiProvider> = new Map(API_PROVIDERS.map((provider) => [provider.id, provider]));

export function apiProviderById(id: string): ApiProvider | undefined {
  return BY_ID.get(id);
}

export function requireApiProvider(id: ApiProviderId): ApiProvider {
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
export function scrubKey(text: string, key: ApiKey | undefined): string {
  return key === undefined ? text : text.replaceAll(key, "***");
}
