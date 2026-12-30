import { z } from "zod";

import { brand } from "@/shared/src/brand.ts";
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
/**
 * Saved when OpenAI is picked but none of its voices: a text is then read in whichever the ChatGPT account has. OpenAI
 * lists no voice of this name, and only one it lists is ever set in the account.
 */
export const ACCOUNT_VOICE = brand<VoiceName>(`${VOICE_PREFIXES.chatgpt}account`);

const PREFIXED_PROVIDERS = [VoiceProvider.GOOGLE, VoiceProvider.CLAUDE, VoiceProvider.CHATGPT] as const;

/** A voice travels by its name alone (the settings, the messages), so the name is what says whose it is. */
export function voiceProvider(name: VoiceName) {
  const prefixed = PREFIXED_PROVIDERS.find(provider => name.startsWith(VOICE_PREFIXES[provider]));
  return (prefixed ?? VoiceProvider.MICROSOFT) satisfies VoiceProvider;
}

/** What the listener's account at a company is to its voices. */
export const AccountState = {
  /** There is none to have. */
  NONE: "none",
  /** Its voices speak for anybody; an account only brings its newest list of them. */
  OPTIONAL: "optional",
  /** It has no voices for anybody who isn't signed in. */
  REQUIRED: "required",
  SIGNED_IN: "signedIn"
} as const;
export const accountStateSchema = z.enum(AccountState);
export type AccountState = z.infer<typeof accountStateSchema>;

/** What an account is to each company's voices while nobody is signed in to it. */
export const SIGNED_OUT_STATES = {
  [VoiceProvider.MICROSOFT]: AccountState.NONE,
  [VoiceProvider.GOOGLE]: AccountState.OPTIONAL,
  [VoiceProvider.CLAUDE]: AccountState.REQUIRED,
  [VoiceProvider.CHATGPT]: AccountState.REQUIRED
} as const satisfies Record<VoiceProvider, AccountState>;
