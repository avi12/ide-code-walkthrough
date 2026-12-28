import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { z } from "zod";

import { findCopilotBrowser } from "@/shared/src/node/copilot/page/browser.ts";
import { launchDevtools } from "@/shared/src/node/copilot/page/devtools.ts";
import type { Devtools } from "@/shared/src/node/copilot/page/devtools.ts";

/**
 * One browser profile for every service's sign-in, kept between them: a listener who signed in to one service with Google
 * is already signed in to Google when the next asks, and only confirms it. The profile holds those cookies as any
 * browser's does, so `forgetSignIns` deletes it.
 */
export const SIGN_IN_PROFILE = path.join(homedir(), ".ide-code-walkthrough", "sign-in-browser");

const POLL_MS = 2000;
const GIVE_UP_MS = 10 * 60_000;
const DELETE_RETRIES = 10;
const DELETE_DELAY_MS = 250;

const cookiesSchema = z.object({
  cookies: z.array(
    z.object({
      name: z.string(),
      value: z.string(),
      domain: z.string()
    })
  )
});
const versionSchema = z.object({ userAgent: z.string() });

/** The cookies of a signed-in site and the User-Agent of the browser that signed in, which Cloudflare ties its clearance to. */
export const browserSessionSchema = z.object({
  cookie: z.string().min(1),
  userAgent: z.string().min(1)
});
export type BrowserSession = z.infer<typeof browserSessionSchema>;

export class SignInFailure extends Error {}

export interface SignInOptions {
  /** The site's own sign-in page: it offers whatever the site does, such as signing in with Google. */
  readonly url: string;
  /** The cookies of this host (and its subdomains) are the session. */
  readonly host: string;
  /** Whether the cookies are a session that works (a lookup only a signed-in account passes). */
  readonly isSession: (session: BrowserSession) => Promise<boolean>;
  readonly signal?: AbortSignal;
  /** The browser profile; the one every service shares unless a test says otherwise. */
  readonly profile?: string;
  /** The seams tests fake. */
  readonly launch?: typeof launchDevtools;
  readonly findBrowser?: () => string | undefined;
  readonly pollMs?: number;
  readonly giveUpMs?: number;
}

async function readCookieHeader({ devtools, host }: { devtools: Devtools; host: string }) {
  const { cookies } = cookiesSchema.parse(await devtools.send({ method: "Storage.getCookies" }));
  return cookies
    .filter(({ domain }) => domain.endsWith(host))
    .map(({ name, value }) => `${name}=${value}`)
    .join("; ");
}

/**
 * Opens a window of its own on a site's sign-in, on the profile made for these (`SIGN_IN_PROFILE`), so the listener signs
 * in as anywhere and nothing is typed for them. It resolves with the cookies once they pass `isSession`;
 * what it returns is for a session store and goes nowhere else.
 */
export async function signInInBrowser({
  url,
  host,
  isSession,
  signal,
  profile = SIGN_IN_PROFILE,
  launch = launchDevtools,
  findBrowser = () =>
    findCopilotBrowser({
      platform: process.platform,
      environment: process.env,
      home: homedir()
    }),
  pollMs = POLL_MS,
  giveUpMs = GIVE_UP_MS
}: SignInOptions) {
  const browser = findBrowser();
  if (browser === undefined) {
    throw new SignInFailure("No Edge or Chrome found to sign in with");
  }

  const devtools = launch({
    browser,
    args: [`--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", url],
    isWindowShown: true
  });
  try {
    const { userAgent } = versionSchema.parse(await devtools.send({ method: "Browser.getVersion" }));
    const deadline = Date.now() + giveUpMs;
    while (Date.now() < deadline) {
      signal?.throwIfAborted();
      await sleep(pollMs, undefined, signal === undefined ? {} : { signal });
      const session = browserSessionSchema.safeParse({
        cookie: await readCookieHeader({
          devtools,
          host
        }),
        userAgent
      });
      if (session.success && (await isSession(session.data))) {
        return session.data;
      }
    }

    throw new SignInFailure("Gave up waiting for a sign-in");
  } finally {
    // Closed through the browser, which lets it save the cookies the next sign-in starts from
    await devtools.close();
  }
}

/** Signs out of every service's browser at once: the profile, and so Google's cookies in it, is deleted. */
export function forgetSignIns(profile = SIGN_IN_PROFILE) {
  return rm(profile, {
    recursive: true,
    force: true,
    maxRetries: DELETE_RETRIES,
    retryDelay: DELETE_DELAY_MS
  });
}
