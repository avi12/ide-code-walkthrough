import { z } from "zod";

import { HttpMethod, HttpOutcomeKind, HttpStatus, send } from "@/shared/src/agent/api/transports/http.ts";
import { parseJson } from "@/shared/src/agent/tools/json.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { RETRY_POLICIES } from "@/shared/src/net/retry.ts";

import { CHAT_CAPABILITY, LAST_ORGANIZATION_COOKIE, ORGANIZATIONS_URL } from "./constants.ts";

const LOOKUP_TIMEOUT_MS = 10_000;

/** The cookies of a signed-in claude.ai and the User-Agent of the browser that signed in, which Cloudflare ties its clearance to. */
export const browserSessionSchema = z.object({
  cookie: z.string().min(1),
  userAgent: z.string().min(1)
});
export type BrowserSession = z.infer<typeof browserSessionSchema>;

export function sessionHeaders({ cookie, userAgent }: BrowserSession) {
  return {
    Cookie: cookie,
    "User-Agent": userAgent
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

/**
 * What claude.ai answers this session at `url`; undefined when it answers anything but that. A check for robots is told
 * as one, since a signed-in listener would otherwise be told to sign in: it is never answered or worked around.
 */
export async function fetchSignedIn({ url, session }: { url: string; session: BrowserSession }) {
  const outcome = await send({
    url,
    method: HttpMethod.GET,
    headers: sessionHeaders(session),
    timeoutMs: LOOKUP_TIMEOUT_MS,
    retry: RETRY_POLICIES.request
  });
  const isRobotCheck = outcome.kind === HttpOutcomeKind.RESPONSE && outcome.isRobotCheck;
  if (isRobotCheck) {
    throw new Error(translate("voices_robot_check"));
  }

  const isAnswered = outcome.kind === HttpOutcomeKind.RESPONSE && outcome.status === HttpStatus.OK;
  return isAnswered ? outcome.body : undefined;
}

/** The id of the organization to speak with; undefined when the session is no sign-in, or does not say which one. */
export async function findChatOrganization(session: BrowserSession) {
  const body = await fetchSignedIn({
    url: ORGANIZATIONS_URL,
    session
  });
  const organizations = body === undefined ? undefined : organizationsSchema.safeParse(parseJson(body)).data;
  return organizations === undefined
    ? undefined
    : chooseOrganization({
        organizations,
        cookie: session.cookie
      });
}
