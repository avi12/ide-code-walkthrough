import { z } from "zod";

import type { VoiceName } from "@/shared/src/model.ts";

/** Whose voice it is, and so the company the narrated text is sent to. */
export const VoiceProvider = {
  MICROSOFT: "microsoft",
  GOOGLE: "google",
  CLAUDE: "claude",
  CHATGPT: "chatgpt"
} as const;
export const voiceProviderSchema = z.enum(VoiceProvider);
export type VoiceProvider = z.infer<typeof voiceProviderSchema>;

/** The companies' own names, which no language translates. */
export const PROVIDER_NAMES = {
  [VoiceProvider.MICROSOFT]: "Microsoft",
  [VoiceProvider.GOOGLE]: "Google",
  [VoiceProvider.CLAUDE]: "Anthropic",
  [VoiceProvider.CHATGPT]: "OpenAI"
} as const satisfies Record<VoiceProvider, string>;

/** Ours: these companies' voices go by plain names, while a Microsoft one always starts with its locale. */
export const VOICE_PREFIXES = {
  [VoiceProvider.GOOGLE]: "google-",
  [VoiceProvider.CLAUDE]: "claude-",
  [VoiceProvider.CHATGPT]: "chatgpt-"
} as const satisfies Partial<Record<VoiceProvider, string>>;
const PREFIXED_PROVIDERS = [VoiceProvider.GOOGLE, VoiceProvider.CLAUDE, VoiceProvider.CHATGPT] as const;

/** A voice travels by its name alone (the settings, the messages), so the name is what says whose it is. */
export function voiceProvider(name: VoiceName) {
  const prefixed = PREFIXED_PROVIDERS.find(provider => name.startsWith(VOICE_PREFIXES[provider]));
  return (prefixed ?? VoiceProvider.MICROSOFT) satisfies VoiceProvider;
}

/** The companies whose voices are had only by a signed-in listener, so their settings offer a way to sign in. */
const PROVIDERS_NEEDING_SIGN_IN: readonly VoiceProvider[] = PREFIXED_PROVIDERS;

export function needsSignIn(provider: VoiceProvider) {
  return PROVIDERS_NEEDING_SIGN_IN.includes(provider);
}
