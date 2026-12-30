import { z } from "zod";

import type { Effort } from "@/shared/src/agent-contract.ts";
import { BuiltInAgentId } from "@/shared/src/agent-contract.ts";
import { brand } from "@/shared/src/brand.ts";
import type { ModelId } from "@/shared/src/model.ts";

/** A secret for an API. Never printed into a message: callers scrub it from anything quoting a server. */
const apiKeySchema = z.string().trim().min(1).brand<"ApiKey">();
export type ApiKey = z.infer<typeof apiKeySchema>;

function isWebAddress(text: string) {
  if (!URL.canParse(text)) {
    return false;
  }

  const url = new URL(text);
  return (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "";
}

/** The root a provider's paths hang off, such as `http://localhost:11434/v1`; always http(s), never a trailing slash. */
const baseUrlSchema = z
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

export const ApiProtocol = {
  ANTHROPIC_MESSAGES: "anthropic-messages",
  OPENAI_CHAT_COMPLETIONS: "openai-chat-completions"
} as const;

export type ApiProtocol = (typeof ApiProtocol)[keyof typeof ApiProtocol];

/** The agents that are API providers; each is one `AgentId`. */
export type ApiProviderId = Extract<BuiltInAgentId, `${string}-api` | "ollama" | "lm-studio" | "openai-compatible">;

export interface ApiProvider {
  readonly id: ApiProviderId;
  readonly displayName: string;
  readonly protocol: ApiProtocol;
  /** False where a key is only sent when the user set one. */
  readonly isKeyRequired: boolean;
  readonly keyVariable: string | undefined;
  readonly defaultBaseUrl: BaseUrl | undefined;
  /** What to ask for when the user picked no model; undefined where the server's own list decides. */
  readonly defaultModel: ModelId | undefined;
  /** True when the model runs on this machine: nothing leaves it, and it costs nothing per call. */
  readonly isLocal: boolean;
  /** Where to get what it needs: the page that makes an API key, or the local server's download. */
  readonly setupPage: string | undefined;
}

type Named = Pick<ApiProvider, "id" | "displayName" | "setupPage">;

/** A provider on the internet, which needs a key. */
function hosted({
  address,
  model,
  ...provider
}: Named & {
  readonly keyVariable: string;
  readonly address: string;
  readonly model: string;
  readonly protocol?: ApiProtocol;
}) {
  return {
    protocol: ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    ...provider,
    isKeyRequired: true,
    defaultBaseUrl: baseUrl(address),
    defaultModel: brand<ModelId>(model),
    isLocal: false
  } satisfies ApiProvider;
}

/** A server on this machine, whose own list says which models it has. */
function local({ address, ...provider }: Named & { readonly address: string }) {
  return {
    ...provider,
    protocol: ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    isKeyRequired: false,
    keyVariable: undefined,
    defaultBaseUrl: baseUrl(address),
    defaultModel: undefined,
    isLocal: true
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
    setupPage: "https://console.anthropic.com/settings/keys"
  }),
  hosted({
    id: BuiltInAgentId.OPENAI_API,
    displayName: "OpenAI API",
    keyVariable: "OPENAI_API_KEY",
    address: "https://api.openai.com/v1",
    model: "gpt-5-mini",
    setupPage: "https://platform.openai.com/api-keys"
  }),
  hosted({
    id: BuiltInAgentId.GEMINI_API,
    displayName: "Gemini API",
    keyVariable: "GEMINI_API_KEY",
    address: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
    setupPage: "https://aistudio.google.com/apikey"
  }),
  hosted({
    id: BuiltInAgentId.META_API,
    displayName: "Meta Llama API",
    keyVariable: "LLAMA_API_KEY",
    address: "https://api.llama.com/compat/v1",
    model: "Llama-3.3-70B-Instruct",
    setupPage: "https://llama.developer.meta.com/api-keys"
  }),
  hosted({
    id: BuiltInAgentId.XAI_API,
    displayName: "xAI API",
    keyVariable: "XAI_API_KEY",
    address: "https://api.x.ai/v1",
    model: "grok-4",
    setupPage: "https://console.x.ai/"
  }),
  hosted({
    id: BuiltInAgentId.MISTRAL_API,
    displayName: "Mistral API",
    keyVariable: "MISTRAL_API_KEY",
    address: "https://api.mistral.ai/v1",
    model: "mistral-large-latest",
    setupPage: "https://console.mistral.ai/api-keys"
  }),
  hosted({
    id: BuiltInAgentId.DEEPSEEK_API,
    displayName: "DeepSeek API",
    keyVariable: "DEEPSEEK_API_KEY",
    address: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    setupPage: "https://platform.deepseek.com/api_keys"
  }),
  hosted({
    id: BuiltInAgentId.GROQ_API,
    displayName: "Groq API",
    keyVariable: "GROQ_API_KEY",
    address: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile",
    setupPage: "https://console.groq.com/keys"
  }),
  hosted({
    id: BuiltInAgentId.OPENROUTER_API,
    displayName: "OpenRouter",
    keyVariable: "OPENROUTER_API_KEY",
    address: "https://openrouter.ai/api/v1",
    model: "openai/gpt-5-mini",
    setupPage: "https://openrouter.ai/settings/keys"
  }),
  local({
    id: BuiltInAgentId.OLLAMA,
    displayName: "Ollama (local)",
    address: "http://localhost:11434/v1",
    setupPage: "https://ollama.com/download"
  }),
  local({
    id: BuiltInAgentId.LM_STUDIO,
    displayName: "LM Studio (local)",
    address: "http://localhost:1234/v1",
    setupPage: "https://lmstudio.ai/download"
  }),
  {
    id: BuiltInAgentId.OPENAI_COMPATIBLE,
    displayName: "OpenAI-compatible endpoint",
    protocol: ApiProtocol.OPENAI_CHAT_COMPLETIONS,
    isKeyRequired: false,
    keyVariable: "OPENAI_COMPATIBLE_API_KEY",
    defaultBaseUrl: undefined,
    defaultModel: undefined,
    isLocal: false,
    setupPage: undefined
  }
];

/** The providers whose API key the user sets (the local servers need none, except the generic OpenAI-compatible one). */
export const KEY_PROVIDERS = API_PROVIDERS.filter(provider => provider.keyVariable !== undefined);

export function apiProviderById(id: string) {
  return API_PROVIDERS.find(provider => provider.id === id);
}

export function requireApiProvider(id: ApiProviderId) {
  const provider = apiProviderById(id);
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
