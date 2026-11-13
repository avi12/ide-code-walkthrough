// The voice vocabulary the subscription engine shares with the API-key engine: one definition, in `../../voice`.
export { ENGLISH, IDLE_VOICE, isVoiceActive, LIVE_LANGUAGES, MAX_CAPTIONS } from "@/shared/src/voice/index.ts";
export type { LiveLanguage, VoiceCommand, VoiceStatus } from "@/shared/src/voice/index.ts";
export type { CaptionView, Speaker, VoiceState } from "@/shared/src/protocol/views.ts";
