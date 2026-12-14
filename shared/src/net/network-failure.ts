// Telling a lost connection from other failures, and whether asking again could be paid for twice.

export const NetworkLoss = {
  /** The request never left: asking again costs nothing. */
  UNSENT: "unsent",
  /** The connection broke after the request may have arrived, so a model may have worked on it already. */
  DROPPED: "dropped"
} as const;
export type NetworkLoss = (typeof NetworkLoss)[keyof typeof NetworkLoss];

const REQUEST_TIMEOUT = 408;
const TOO_MANY_REQUESTS = 429;
const SERVER_ERRORS = 500;
const GATEWAY_TIMEOUT = 504;

/**
 * Whether a status is worth asking again. A request that is not idempotent (a model's) is not resent after a gateway
 * timeout: the server behind the gateway may still be generating.
 */
export function isRetryableStatus({ status, isIdempotent }: { status: number; isIdempotent: boolean }) {
  const isPassing = status === REQUEST_TIMEOUT || status === TOO_MANY_REQUESTS || status >= SERVER_ERRORS;
  return isPassing && (isIdempotent || status !== GATEWAY_TIMEOUT);
}

const UNSENT_CODES: ReadonlySet<string> = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
  "ENETDOWN",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT"
]);

function codeOf(value: unknown) {
  const hasCode = typeof value === "object" && value !== null && "code" in value;
  return hasCode && typeof value.code === "string" ? value.code : undefined;
}

/** Whether `fetch` failed before a connection was made. */
export function isUnsentError(error: unknown) {
  const cause = error instanceof Error ? error.cause : undefined;
  const code = codeOf(cause) ?? codeOf(error);
  return code !== undefined && UNSENT_CODES.has(code);
}

const LOST_CONNECTION =
  /ENOTFOUND|EAI_AGAIN|ENETUNREACH|ENETDOWN|EHOSTUNREACH|ECONNRESET|ECONNREFUSED|ECONNABORTED|ETIMEDOUT|UND_ERR_|net::ERR_(?:INTERNET|NETWORK|CONNECTION|NAME_NOT)|fetch failed|socket hang up|network (?:error|is unreachable|connection lost)|connection (?:error|reset|lost|timed out)|stream disconnected|getaddrinfo/i;

/** For agents that only report words (a CLI's last line): whether they say the network failed them. */
export function looksLikeNetworkLoss(message: string) {
  return LOST_CONNECTION.test(message);
}
