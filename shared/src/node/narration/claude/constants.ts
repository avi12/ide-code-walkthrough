// Read from claude.ai's own page while it spoke a reply (research/claude.md in avi/reverse-engineer-edge-tts)
export const CLAUDE_HOST = "claude.ai";
export const CLAUDE_ORIGIN = `https://${CLAUDE_HOST}`;
export const SIGN_IN_URL = `${CLAUDE_ORIGIN}/login`;
/** The new chat claude.ai opens once somebody is signed in. */
export const SIGNED_IN_URL = `${CLAUDE_ORIGIN}/new`;
export const ORGANIZATIONS_URL = `${CLAUDE_ORIGIN}/api/organizations`;
/** What claude.ai hands Claude's apps as they start, the voices they offer among it. */
export function appStartUrl(organization: string) {
  const parameters = new URLSearchParams({
    statsig_hashing_algorithm: "djb2",
    growthbook_format: "sdk",
    include_system_prompts: "false"
  });
  return `${CLAUDE_ORIGIN}/edge-api/bootstrap/${organization}/app_start?${parameters}`;
}
/** The setting that holds the voices, by the name claude.ai gives it: the djb2 hash of `mobile_deedee_config`. */
export const VOICES_SETTING = "3144359428";
export const SPEECH_SOCKET_URL = `wss://${CLAUDE_HOST}/api/ws/text_to_speech/text_stream`;

/** The organization of a plan that chats: an account can hold an API one beside it, and only the chat one speaks. */
export const CHAT_CAPABILITY = "chat";
/** The cookie in which claude.ai keeps the organization its listener last used. */
export const LAST_ORGANIZATION_COOKIE = "lastActiveOrg";

export const SpeechParameter = {
  OUTPUT_FORMAT: "output_format",
  VOICE: "voice",
  SPEED: "tts_speed",
  CLIENT_PLATFORM: "client_platform",
  ORGANIZATION: "organization_uuid",
  BACKEND: "speech_backend"
} as const;

/** What the page asks for: Opus at 48 kHz and 32 kbps, in packets of 20 ms. */
export const FIXED_SPEECH_PARAMETERS = {
  [SpeechParameter.OUTPUT_FORMAT]: "opus_48000_32",
  [SpeechParameter.CLIENT_PLATFORM]: "web_claude_ai",
  [SpeechParameter.BACKEND]: "claudeai-speech"
} as const;

/** The service takes 0.7 to 1.5 and refuses the rest with close code 1003, so the clip is brought to the speed after. */
export const NORMAL_SPEED = "1.00";

/** The page splits text at 800 characters; the service streams a longer one, but only ends when all of it is spoken. */
export const MAX_REQUEST_LENGTH = 800;
/** With no session the handshake is refused, and a socket reports that as a plain failure to connect. */
export const FIRST_ANSWER_TIMEOUT_MS = 10_000;
