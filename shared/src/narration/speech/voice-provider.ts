import { z } from "zod";

import type { VoiceName } from "@/shared/src/model.ts";

/** Whose voice it is, and so the company the narrated text is sent to. */
export const VoiceProvider = {
  MICROSOFT: "microsoft",
  GOOGLE: "google",
  CLAUDE: "claude"
} as const;
export const voiceProviderSchema = z.enum(VoiceProvider);
export type VoiceProvider = z.infer<typeof voiceProviderSchema>;

/** The companies' own names, which no language translates. */
export const PROVIDER_NAMES = {
  [VoiceProvider.MICROSOFT]: "Microsoft",
  [VoiceProvider.GOOGLE]: "Google",
  [VoiceProvider.CLAUDE]: "Claude"
} as const satisfies Record<VoiceProvider, string>;

/** Ours: Google's voices go by plain names, while a Microsoft one always starts with its locale. */
export const GOOGLE_VOICE_PREFIX = "google-";
/** Ours too: Claude's voices go by plain names. */
export const CLAUDE_VOICE_PREFIX = "claude-";

/** A voice travels by its name alone (the settings, the messages), so the name is what says whose it is. */
export function voiceProvider(name: VoiceName) {
  if (name.startsWith(GOOGLE_VOICE_PREFIX)) {
    return VoiceProvider.GOOGLE;
  }

  return (
    name.startsWith(CLAUDE_VOICE_PREFIX) ? VoiceProvider.CLAUDE : VoiceProvider.MICROSOFT
  ) satisfies VoiceProvider;
}

/** The companies whose voices are had only by a signed-in listener, so their settings offer a way to sign in. */
const PROVIDERS_NEEDING_SIGN_IN: readonly VoiceProvider[] = [VoiceProvider.GOOGLE, VoiceProvider.CLAUDE];

export function needsSignIn(provider: VoiceProvider) {
  return PROVIDERS_NEEDING_SIGN_IN.includes(provider);
}
