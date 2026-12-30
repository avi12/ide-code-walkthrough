// A listener's sign-in at one site, kept so that everything after it is a plain HTTPS request: the cookies the site gave
// the browser it was signed in with. They go to that site alone, and are never logged, shown or put in an error message.
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { z } from "zod";

import type { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { appFolder } from "@/shared/src/node/files/app-folder.ts";
import { PROTECTED_EXTENSION } from "@/shared/src/node/files/protected-file.ts";
import { createSealedStore } from "@/shared/src/node/files/sealed-store.ts";
import type { SealedStore } from "@/shared/src/node/files/sealed-store.ts";
import { DAY_MS } from "@/shared/src/time.ts";

import { accountLabel, siteAccountSchema } from "./account/site-account.ts";
import type { SiteAccount } from "./account/site-account.ts";

const FOLDER = appFolder();
const REQUEST_TIMEOUT_MS = 60_000;
/** How long a sign-in waits to learn whose it is: it is as good without. */
const ACCOUNT_TIMEOUT_MS = 10_000;
/** A site renews its cookies with nearly every answer; sealing them that often would only slow the host down. */
const RESEAL_AFTER_MS = DAY_MS;
/** Cloudflare's word that it checked the browser that signed in. It is not about this process, so it stays there. */
const BROWSER_CHECK_COOKIES: ReadonlySet<string> = new Set(["cf_clearance", "__cf_bm"]);
const SET_COOKIE = /^\s*(?<name>[^=;\s]+)=(?<value>[^;]*)(?<attributes>.*)$/su;
const EXPIRED_AGE = /;\s*max-age=(?:0|-\d+)\s*(?:;|$)/iu;
const EXPIRY = /;\s*expires=(?<date>[^;]+)/iu;

const siteCookieSchema = z.object({
  name: z.string().min(1),
  value: z.string()
});
export const siteCookiesSchema = z.array(siteCookieSchema);
export type SiteCookie = z.infer<typeof siteCookieSchema>;

const keptSessionSchema = z.object({
  sealedAt: z.number(),
  cookies: siteCookiesSchema.min(1),
  account: siteAccountSchema.optional()
});
export type KeptSession = z.infer<typeof keptSessionSchema>;

/** A sign-in in use, and all that goes with it when it does. */
interface HeldSignIn {
  readonly cookies: Map<string, string>;
  sealedAt: number;
  /** Whose it is, once the site said so. */
  account?: SiteAccount | undefined;
  /** The site being asked whose it is, which it is once in this process. */
  asking?: Promise<void>;
}

export interface SiteRequest {
  readonly path: string;
  readonly method?: "GET" | "POST" | "PATCH";
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string | URLSearchParams;
}

export interface SiteSession {
  readonly origin: string;
  isSignedIn(): Promise<boolean>;
  /**
   * Takes over the sign-in just made in a browser, once `read` answered something with it, and answers that. Until then,
   * and when it answers nothing, whoever was signed in stays so, and what is kept of them is not touched: it may only be
   * that it cannot be read now. `openAsker` is for a site that has to be asked in another way until then.
   */
  adopt<Result>(signIn: {
    cookies: readonly SiteCookie[];
    read: (asker: SiteSession) => Promise<Result | undefined>;
    openAsker?: () => Promise<SiteSession>;
  }): Promise<Result | undefined>;
  forget(): Promise<void>;
  /** Who is signed in. The site is asked only while that is not known; undefined when it does not say. */
  account(): Promise<SiteAccount | undefined>;
  cookie(name: string): Promise<string | undefined>;
  /** What a request to the site carries; undefined when nobody is signed in. */
  headers(): Promise<Record<string, string> | undefined>;
  /** Asks the site; undefined when nobody is signed in. A redirect is an answer, and is not followed. */
  request(request: SiteRequest): Promise<Response | undefined>;
}

function isExpired(attributes: string) {
  const date = EXPIRY.exec(attributes)?.groups?.date;
  return EXPIRED_AGE.test(attributes) || (date !== undefined && Date.parse(date) <= Date.now());
}

/** `session` for what is asked beside its use: no answer to that signs anybody out. */
function harmless(session: SiteSession) {
  return {
    ...session,
    forget: () => Promise.resolve()
  } satisfies SiteSession;
}

function listedCookies(jar: ReadonlyMap<string, string>) {
  return Array.from(
    jar,
    ([name, value]) =>
      ({
        name,
        value
      }) satisfies SiteCookie
  );
}

export function createSiteSession({
  provider,
  origin,
  store = createSealedStore({
    file: path.join(FOLDER, `${provider}-session${PROTECTED_EXTENSION}`),
    schema: keptSessionSchema
  }),
  readAccount,
  fetch = globalThis.fetch
}: {
  provider: VoiceProvider;
  origin: string;
  /** Asks the site who is signed in; absent for one that is not asked. */
  readAccount?: (asker: SiteSession) => Promise<SiteAccount | undefined>;
  store?: SealedStore<KeptSession>;
  /** The seam tests fake. */
  fetch?: typeof globalThis.fetch;
}) {
  let held: HeldSignIn | undefined;
  /** The sealed sign-in `held` was made of. */
  let kept: KeptSession | undefined;

  /** A sign-in, another account or a sign-out in another IDE of this user holds here too. */
  async function load() {
    const latest = await store.load();
    if (latest !== kept) {
      kept = latest;
      held = latest && {
        cookies: new Map(latest.cookies.map(({ name, value }) => [name, value])),
        sealedAt: latest.sealedAt,
        account: latest.account
      };
    }

    return held;
  }

  async function seal(signIn: HeldSignIn) {
    signIn.sealedAt = Date.now();
    const sealed = {
      sealedAt: signIn.sealedAt,
      cookies: listedCookies(signIn.cookies),
      account: signIn.account
    } satisfies KeptSession;
    // Before it is written: what is asked meanwhile goes on with this very sign-in
    kept = sealed;
    await store.save(sealed);
  }

  async function forget() {
    held = undefined;
    kept = undefined;
    await store.forget();
  }

  /** Follows the cookies the site renews or takes back, as a browser does. */
  async function follow({ response, signIn }: { response: Response; signIn: HeldSignIn }) {
    const { cookies, sealedAt } = signIn;
    const renewals = response.headers.getSetCookie();
    for (const renewal of renewals) {
      const { name, value = "", attributes = "" } = SET_COOKIE.exec(renewal)?.groups ?? {};
      if (name === undefined) {
        continue;
      }

      if (isExpired(attributes)) {
        cookies.delete(name);
      } else {
        cookies.set(name, value);
      }
    }
    const isDue = renewals.length > 0 && cookies.size > 0 && Date.now() - sealedAt > RESEAL_AFTER_MS;
    // An answer to a sign-in that was let go of meanwhile brings nothing of it back
    const isSealedAgain = isDue && (await load()) === signIn;
    if (isSealedAgain) {
      await seal(signIn);
    }
  }

  function headersOf({ cookies }: HeldSignIn) {
    return {
      Origin: origin,
      Cookie: Array.from(cookies, ([name, value]) => `${name}=${value}`).join("; ")
    };
  }

  /** Asks the site as one sign-in, whoever is signed in by the time it answers. */
  async function askAs({ signIn, request }: { signIn: HeldSignIn; request: SiteRequest }) {
    const { path: target, method = "GET", headers: extra, body } = request;
    const response = await fetch(new URL(target, origin), {
      method,
      headers: {
        ...extra,
        ...headersOf(signIn)
      },
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      ...(body === undefined ? {} : { body })
    });
    await follow({
      response,
      signIn
    });
    return response;
  }

  /** Asks the site whose a sign-in is. A failure is not told: its reason could hold what the site knows of them. */
  async function identify({ signIn, asker }: { signIn: HeldSignIn; asker: SiteSession }) {
    const account = await Promise.race([
      readAccount?.(harmless(asker)).catch(() => {}),
      sleep(ACCOUNT_TIMEOUT_MS, undefined, { ref: false })
    ]);
    const isKnown = account !== undefined && accountLabel(account) !== undefined;
    if (isKnown) {
      signIn.account = account;
    }
  }

  async function learnAccount(signIn: HeldSignIn) {
    await identify({
      signIn,
      asker: {
        ...session,
        cookie: name => Promise.resolve(signIn.cookies.get(name)),
        request: request =>
          askAs({
            signIn,
            request
          })
      }
    });
    const isWorthKeeping = signIn.account !== undefined && (await load()) === signIn;
    if (isWorthKeeping) {
      await seal(signIn);
    }
  }

  const session = {
    origin,
    isSignedIn: async () => (await load()) !== undefined,
    async adopt({ cookies, read, openAsker }) {
      const own = cookies.filter(({ name }) => !BROWSER_CHECK_COOKIES.has(name));
      if (own.length === 0) {
        return undefined;
      }

      const former = await load();
      const signIn = {
        cookies: new Map(own.map(({ name, value }) => [name, value])),
        // As if sealed just now, so that no answer to `read` has it sealed before its time
        sealedAt: Date.now()
      } satisfies HeldSignIn;
      held = signIn;
      let isTaken = false;
      try {
        // One the site turns down is not taken, and whoever was signed in before is not signed out for it
        const asker = harmless((await openAsker?.()) ?? session);
        const result = await read(asker);
        isTaken = result !== undefined;

        if (isTaken) {
          await identify({
            signIn,
            asker
          });
        }

        return result;
      } finally {
        held = isTaken ? signIn : former;

        if (isTaken) {
          await seal(signIn);
        }
      }
    },
    forget,
    async account() {
      const signIn = await load();
      if (signIn !== undefined && signIn.account === undefined) {
        signIn.asking ??= learnAccount(signIn);
        await signIn.asking;
      }

      // Somebody else may have signed in while the site was asked
      return (await load())?.account;
    },
    cookie: async name => (await load())?.cookies.get(name),
    async headers() {
      const signIn = await load();
      return signIn && headersOf(signIn);
    },
    async request(request) {
      const signIn = await load();
      return (
        signIn &&
        askAs({
          signIn,
          request
        })
      );
    }
  } satisfies SiteSession;
  return session;
}
