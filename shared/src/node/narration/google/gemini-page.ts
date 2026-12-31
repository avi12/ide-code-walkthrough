// Gemini's page, which Google's part of the narration reads what it needs from: as anybody, or as whoever is signed in
import { HttpMethod, HttpOutcomeKind, HttpStatus, isRobotCheck, send } from "@/shared/src/agent/api/transports/http.ts";
import { parseJson } from "@/shared/src/agent/tools/json.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { RETRY_POLICIES } from "@/shared/src/net/retry.ts";
import { fetchWithLongHeaders } from "@/shared/src/node/long-header-fetch.ts";
import { siteAccountSchema } from "@/shared/src/node/narration/site/account/site-account.ts";
import type { SiteRequest, SiteSession } from "@/shared/src/node/narration/site/site-session.ts";

export const GEMINI_ORIGIN = "https://gemini.google.com";
export const GEMINI_PAGE_PATH = "/app";
/** Google's sign-in goes on to it once somebody is signed in. */
export const GEMINI_URL = `${GEMINI_ORIGIN}${GEMINI_PAGE_PATH}`;
const PAGE_TIMEOUT_MS = 10_000;

/** What the page tells its toolbar of who is signed in, the same in every language: the name, then the picture. */
const TOOLBAR_ACCOUNT =
  /,(?<name>"(?:[^"\\]|\\.)*"),(?<picture>"https:\/\/[^"]+\.googleusercontent\.com\/ogw\/[^"]*")/u;

/** The seam tests fake: Gemini's page as text, or undefined when it cannot be had. It rejects on a check for robots. */
export type FetchPage = () => Promise<string | undefined>;

/** The page as anybody gets it, without a sign-in. Google answers a busy connection with a check for robots instead. */
export async function fetchGeminiPage({ fetch = fetchWithLongHeaders }: { fetch?: typeof globalThis.fetch } = {}) {
  const outcome = await send({
    url: GEMINI_URL,
    method: HttpMethod.GET,
    headers: {},
    timeoutMs: PAGE_TIMEOUT_MS,
    fetch,
    retry: RETRY_POLICIES.request
  });
  if (outcome.kind !== HttpOutcomeKind.RESPONSE) {
    return undefined;
  }

  if (outcome.isRobotCheck === true) {
    throw new Error(translate("voices_robot_check"));
  }

  return outcome.status === HttpStatus.OK ? outcome.body : undefined;
}

/** Asks Gemini as whoever is signed in; undefined when nobody is. */
export async function askGemini({ session, request }: { session: SiteSession; request: SiteRequest }) {
  const response = await session.request(request);
  if (response?.ok === false) {
    throw new Error(
      isRobotCheck(response) ? translate("voices_robot_check") : `Gemini answered with status ${response.status}`
    );
  }

  return response?.text();
}

/** Who is signed in to Google; undefined for nobody, whose name the page leaves empty. */
export async function readGoogleAccount(session: SiteSession) {
  const html = await askGemini({
    session,
    request: {
      path: GEMINI_PAGE_PATH
    }
  });
  const { name = "", picture = "" } = TOOLBAR_ACCOUNT.exec(html ?? "")?.groups ?? {};
  return siteAccountSchema.safeParse({
    name: parseJson(name),
    picture: parseJson(picture)
  }).data;
}
