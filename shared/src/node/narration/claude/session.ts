import { z } from "zod";

import { HttpMethod, HttpOutcomeKind, HttpStatus, send } from "@/shared/src/agent/api/transports/http.ts";
import { RETRY_POLICIES } from "@/shared/src/net/retry.ts";
import { browserSessionSchema } from "@/shared/src/node/narration/browser-sign-in.ts";
import type { BrowserSession } from "@/shared/src/node/narration/browser-sign-in.ts";

import { CHAT_CAPABILITY, CLAUDE_ORIGIN, LAST_ORGANIZATION_COOKIE, ORGANIZATIONS_URL } from "./constants.ts";

const LOOKUP_TIMEOUT_MS = 10_000;

/** What stands in for the browser outside one: the cookies of a signed-in claude.ai and the browser's User-Agent. */
export const claudeSessionSchema = browserSessionSchema;
export type ClaudeSession = BrowserSession;

export function sessionHeaders({ cookie, userAgent }: ClaudeSession) {
  return {
    Cookie: cookie,
    "User-Agent": userAgent
  } satisfies Record<string, string>;
}

/** The headers of the socket's handshake, as the page's own would be. */
export function handshakeHeaders(session: ClaudeSession) {
  return {
    Origin: CLAUDE_ORIGIN,
    ...sessionHeaders(session)
  } satisfies Record<string, string>;
}

// Only what is read: the account's other fields change as Anthropic's settings do
const organizationsSchema = z.array(
  z.object({
    uuid: z.uuid(),
    capabilities: z.array(z.string())
  })
);

/**
 * The organization to speak with: the only one that chats, or of several the one claude.ai itself was last left on.
 * Never a guess, since a text would then go to an employer's organization, say; undefined when it cannot be told.
 */
export function chooseOrganization({
  organizations,
  cookie
}: {
  organizations: z.infer<typeof organizationsSchema>;
  cookie: string;
}) {
  const chatting = organizations.filter(({ capabilities }) => capabilities.includes(CHAT_CAPABILITY));
  if (chatting.length <= 1) {
    return chatting[0]?.uuid;
  }

  const cookies = cookie.split("; ");
  return chatting.find(({ uuid }) => cookies.includes(`${LAST_ORGANIZATION_COOKIE}=${uuid}`))?.uuid;
}

/** The id of the organization to speak with; undefined when the session is no sign-in, or does not say which one. */
export async function findChatOrganization(session: ClaudeSession) {
  const outcome = await send({
    url: ORGANIZATIONS_URL,
    method: HttpMethod.GET,
    headers: sessionHeaders(session),
    timeoutMs: LOOKUP_TIMEOUT_MS,
    retry: RETRY_POLICIES.request
  });
  const isAnswered = outcome.kind === HttpOutcomeKind.RESPONSE && outcome.status === HttpStatus.OK;
  if (!isAnswered) {
    return undefined;
  }

  try {
    const parsed = organizationsSchema.safeParse(JSON.parse(outcome.body));
    return parsed.success
      ? chooseOrganization({
          organizations: parsed.data,
          cookie: session.cookie
        })
      : undefined;
  } catch {
    return undefined;
  }
}
