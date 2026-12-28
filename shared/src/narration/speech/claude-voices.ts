// The five voices claude.ai's own settings offer (research/claude.md in avi/reverse-engineer-edge-tts)
import { z } from "zod";

import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";

import { ANY_LANGUAGE } from "./types.ts";
import type { Voice } from "./types.ts";
import { CLAUDE_VOICE_PREFIX } from "./voice-provider.ts";

/** Claude's voices by the names it shows. */
export const ClaudeVoice = {
  BUTTERY: "claude-Buttery",
  AIRY: "claude-Airy",
  MELLOW: "claude-Mellow",
  GLASSY: "claude-Glassy",
  ROUNDED: "claude-Rounded"
} as const;
export const claudeVoiceSchema = z.enum(ClaudeVoice);
export type ClaudeVoice = z.infer<typeof claudeVoiceSchema>;

/** What the speech service calls it: the name in lower case. The service takes any id and quietly falls back to a default. */
export function claudeServerId(voice: ClaudeVoice) {
  return voice.slice(CLAUDE_VOICE_PREFIX.length).toLowerCase();
}

/** The service has no voice list, and a voice has no language or gender of its own: the language comes from the text. */
export const CLAUDE_VOICES = claudeVoiceSchema.options.map(
  name =>
    ({
      shortName: brand<VoiceName>(name),
      locale: ANY_LANGUAGE,
      gender: undefined
    }) satisfies Voice
);
