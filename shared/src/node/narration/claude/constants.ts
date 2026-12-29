// Read from claude.ai's own page while it spoke a reply (research/claude.md in avi/reverse-engineer-edge-tts)
export const CLAUDE_HOST = "claude.ai";
export const CLAUDE_ORIGIN = `https://${CLAUDE_HOST}`;
export const SIGN_IN_URL = `${CLAUDE_ORIGIN}/login`;
/** The new chat claude.ai opens once somebody is signed in. */
export const SIGNED_IN_URL = `${CLAUDE_ORIGIN}/new`;

/** The page splits text at 800 characters; the service streams a longer one, but only ends when all of it is spoken. */
export const MAX_REQUEST_LENGTH = 800;
