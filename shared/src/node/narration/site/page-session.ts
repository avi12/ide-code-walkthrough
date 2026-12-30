import { setTimeout as sleep } from "node:timers/promises";

import { z } from "zod";

import { translate } from "@/shared/src/i18n/index.ts";
import type { openTab } from "@/shared/src/node/browser/tab.ts";
import type { SiteSession } from "@/shared/src/node/narration/site/site-session.ts";

/** A page of any site that runs no script and shows nothing. */
export const PLAIN_PAGE = "/robots.txt";
const OPEN_TIMEOUT_MS = 20_000;
const REQUEST_TIMEOUT_MS = 60_000;
const STEP_MS = 100;

const replySchema = z.object({
  status: z.number(),
  headers: z.array(z.tuple([z.string(), z.string()])),
  body: z.string()
});

/**
 * `session` for as long as its browser is still open after the sign-in: it asks from a page of the site, for what the
 * site answers only to a browser.
 */
export async function pageSession({
  session,
  tab
}: {
  session: SiteSession;
  tab: Pick<Awaited<ReturnType<typeof openTab>>, "evaluate">;
}) {
  const deadline = Date.now() + OPEN_TIMEOUT_MS;
  while ((await tab.evaluate("location.origin").catch(() => {})) !== session.origin) {
    if (Date.now() > deadline) {
      throw new Error(translate("sign_in_site_silent"));
    }

    await sleep(STEP_MS);
  }

  return {
    ...session,
    async request({ path, method, headers, body }) {
      const init = JSON.stringify({
        method,
        headers,
        body: body?.toString()
      });
      const reply = replySchema.safeParse(
        await tab.evaluate(
          `(async () => {
          const response = await fetch(${JSON.stringify(path)}, {
            ...${init},
            signal: AbortSignal.timeout(${REQUEST_TIMEOUT_MS})
          });
          return { status: response.status, headers: [...response.headers], body: await response.text() };
        })()`
        )
      ).data;
      if (reply === undefined) {
        throw new Error(translate("sign_in_site_silent"));
      }

      return new Response(reply.body, {
        status: reply.status,
        headers: reply.headers
      });
    }
  } satisfies SiteSession;
}
