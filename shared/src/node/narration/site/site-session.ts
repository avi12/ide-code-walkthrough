// A listener's sign-in at one site, kept so that everything after it is a plain HTTPS request: the cookies the site gave
// the browser it was signed in with. They go to that site alone, and are never logged, shown or put in an error message.
import path from "node:path";

import { z } from "zod";

import type { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { appFolder } from "@/shared/src/node/files/app-folder.ts";
import { DAY_MS } from "@/shared/src/node/files/json-file.ts";
import { PROTECTED_EXTENSION } from "@/shared/src/node/files/protected-file.ts";
import { createSealedStore } from "@/shared/src/node/files/sealed-store.ts";
import type { SealedStore } from "@/shared/src/node/files/sealed-store.ts";

const FOLDER = appFolder();
const REQUEST_TIMEOUT_MS = 60_000;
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
  cookies: siteCookiesSchema.min(1)
});
export type KeptSession = z.infer<typeof keptSessionSchema>;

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
   * that it cannot be read now.
   */
  adopt<Result>(signIn: {
    cookies: readonly SiteCookie[];
    read: () => Promise<Result | undefined>;
  }): Promise<Result | undefined>;
  forget(): Promise<void>;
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
  fetch = globalThis.fetch
}: {
  provider: VoiceProvider;
  origin: string;
  store?: SealedStore<KeptSession>;
  /** The seam tests fake. */
  fetch?: typeof globalThis.fetch;
}) {
  let jar: Map<string, string> | undefined;
  let sealedAt = 0;
  /** The sealed sign-in `jar` belongs to. */
  let kept: KeptSession | undefined;

  /** A sign-in, another account or a sign-out in another IDE of this user holds here too. */
  async function load() {
    const latest = await store.load();
    if (latest !== kept) {
      kept = latest;
      jar = latest && new Map(latest.cookies.map(({ name, value }) => [name, value]));
      sealedAt = latest?.sealedAt ?? 0;
    }

    return jar;
  }

  async function seal(cookies: ReadonlyMap<string, string>) {
    sealedAt = Date.now();
    const sealed = {
      sealedAt,
      cookies: listedCookies(cookies)
    } satisfies KeptSession;
    try {
      await store.save(sealed);
      kept = sealed;
    } catch {
      // Where it can't be kept safe it isn't kept: the sign-in then lasts until the IDE closes
    }
  }

  async function forget() {
    jar = undefined;
    kept = undefined;
    await store.forget();
  }

  /** Follows the cookies the site renews or takes back, as a browser does. */
  async function follow({ response, cookies }: { response: Response; cookies: Map<string, string> }) {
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
    const isSealedAgain = isDue && (await load()) === cookies;
    if (isSealedAgain) {
      await seal(cookies);
    }
  }

  async function headers() {
    const cookies = await load();
    return cookies === undefined
      ? undefined
      : {
          Origin: origin,
          Cookie: Array.from(cookies, ([name, value]) => `${name}=${value}`).join("; ")
        };
  }

  return {
    origin,
    isSignedIn: async () => (await load()) !== undefined,
    async adopt({ cookies, read }) {
      const own = cookies.filter(({ name }) => !BROWSER_CHECK_COOKIES.has(name));
      if (own.length === 0) {
        return undefined;
      }

      const former = {
        jar: await load(),
        sealedAt
      };
      const taken = new Map(own.map(({ name, value }) => [name, value]));
      jar = taken;
      // As if sealed just now, so that no answer to `read` has it sealed before its time
      sealedAt = Date.now();
      let isTaken = false;
      try {
        const result = await read();
        isTaken = result !== undefined;
        return result;
      } finally {
        if (isTaken) {
          jar = taken;
          await seal(taken);
        } else {
          ({ jar, sealedAt } = former);
        }
      }
    },
    forget,
    cookie: async name => (await load())?.get(name),
    headers,
    async request({ path: target, method = "GET", headers: extra, body }) {
      const cookies = await load();
      const own = await headers();
      if (cookies === undefined || own === undefined) {
        return undefined;
      }

      const response = await fetch(new URL(target, origin), {
        method,
        headers: {
          ...extra,
          ...own
        },
        redirect: "manual",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        ...(body === undefined ? {} : { body })
      });
      await follow({
        response,
        cookies
      });
      return response;
    }
  } satisfies SiteSession;
}
