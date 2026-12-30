import { describe, expect, it, vi } from "vitest";

import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { DAY_MS } from "@/shared/src/time.ts";

import type { SiteAccount } from "./account/site-account.ts";
import { createSiteSession } from "./site-session.ts";
import type { KeptSession, SiteCookie, SiteSession } from "./site-session.ts";

const ORIGIN = "https://site.example";

function memoryStore(kept?: KeptSession) {
  let secret = kept;
  return {
    load: () => Promise.resolve(secret),
    save: vi.fn((next: KeptSession) => {
      secret = next;
      return Promise.resolve();
    }),
    forget() {
      secret = undefined;
      return Promise.resolve();
    }
  };
}

function sessionWith({
  kept,
  setCookies = [],
  readAccount = () => Promise.resolve(undefined)
}: {
  kept?: KeptSession;
  setCookies?: readonly string[];
  readAccount?: (asker: SiteSession) => Promise<SiteAccount | undefined>;
}) {
  const store = memoryStore(kept);
  const fetch = vi.fn<typeof globalThis.fetch>(() =>
    Promise.resolve(
      new Response("{}", { headers: setCookies.map(value => ["set-cookie", value] satisfies [string, string]) })
    )
  );
  return {
    store,
    fetch,
    session: createSiteSession({
      provider: VoiceProvider.CHATGPT,
      origin: ORIGIN,
      store,
      readAccount,
      fetch
    })
  };
}

const TOKEN = {
  name: "token",
  value: "abc"
};
const OTHER_TOKEN = {
  name: "token",
  value: "other"
};

function signedInWith(...cookies: readonly SiteCookie[]) {
  return {
    cookies,
    read: () => Promise.resolve("read")
  };
}

describe("a site session", () => {
  it("asks nothing of the site until somebody signed in", async () => {
    const { session, fetch } = sessionWith({});
    expect(await session.isSignedIn()).toBe(false);
    expect(await session.request({ path: "/voices" })).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends the cookies of the sign-in, without Cloudflare's word about the browser", async () => {
    const { session, fetch } = sessionWith({});
    await session.adopt(
      signedInWith(TOKEN, {
        name: "cf_clearance",
        value: "checked"
      })
    );
    await session.request({ path: "/voices" });
    expect(String(fetch.mock.calls[0]?.[0])).toBe(`${ORIGIN}/voices`);
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({
      redirect: "manual",
      headers: {
        Cookie: "token=abc",
        Origin: ORIGIN
      }
    });
  });

  it("follows renewed and expired cookies, and seals them again only after a day", async () => {
    const kept = {
      sealedAt: Date.now(),
      cookies: [
        TOKEN,
        {
          name: "old",
          value: "1"
        }
      ]
    };
    const setCookies = ["token=def=; Path=/; HttpOnly", "old=; Max-Age=0; Path=/"];
    const fresh = sessionWith({
      kept,
      setCookies
    });
    await fresh.session.request({ path: "/" });
    expect(await fresh.session.headers()).toMatchObject({ Cookie: "token=def=" });
    expect(fresh.store.save).not.toHaveBeenCalled();
    const aged = sessionWith({
      kept: {
        ...kept,
        sealedAt: Date.now() - 2 * DAY_MS
      },
      setCookies
    });
    await aged.session.request({ path: "/" });
    expect(aged.store.save).toHaveBeenCalledTimes(1);
  });

  it("goes over to the account another IDE signed in to, and is signed out when another IDE signs out", async () => {
    const { session, store } = sessionWith({});
    await session.adopt(signedInWith(TOKEN));
    await store.save({
      sealedAt: Date.now(),
      cookies: [OTHER_TOKEN]
    });
    expect(await session.headers()).toMatchObject({ Cookie: "token=other" });
    await store.forget();
    expect(await session.isSignedIn()).toBe(false);
  });

  it("brings nothing back when it is forgotten while the site answers", async () => {
    const { session, store, fetch } = sessionWith({
      kept: {
        sealedAt: Date.now() - 2 * DAY_MS,
        cookies: [TOKEN]
      }
    });
    fetch.mockImplementationOnce(async () => {
      await session.forget();
      return new Response("{}", { headers: [["set-cookie", "token=def"]] });
    });
    await session.request({ path: "/" });
    expect(store.save).not.toHaveBeenCalled();
    expect(await session.isSignedIn()).toBe(false);
  });

  it("asks with a new sign-in at once, and keeps it when that brought an answer", async () => {
    const { session, store } = sessionWith({});
    const answer = await session.adopt({
      cookies: [TOKEN],
      read: () => session.cookie(TOKEN.name)
    });
    expect(answer).toBe(TOKEN.value);
    expect(store.save).toHaveBeenCalledTimes(1);
    expect(await session.isSignedIn()).toBe(true);
  });

  it("leaves whoever was signed in, and their file, when nobody signed in or that brought nothing", async () => {
    const { session, store } = sessionWith({
      kept: {
        sealedAt: Date.now(),
        cookies: [TOKEN]
      },
      setCookies: ["token=renewed"]
    });
    const forget = vi.spyOn(store, "forget");
    expect(await session.adopt(signedInWith())).toBeUndefined();
    const isRead = await session.adopt({
      cookies: [OTHER_TOKEN],
      async read() {
        await session.request({ path: "/" });
      }
    });
    expect(isRead).toBeUndefined();
    await expect(
      session.adopt({
        cookies: [OTHER_TOKEN],
        read: () => Promise.reject(new Error("the site is down"))
      })
    ).rejects.toThrow("down");
    const isTurnedDown = await session.adopt({
      cookies: [OTHER_TOKEN],
      read: asker => asker.forget()
    });
    expect(isTurnedDown).toBeUndefined();
    expect(await session.cookie(TOKEN.name)).toBe(TOKEN.value);
    expect(store.save).not.toHaveBeenCalled();
    expect(forget).not.toHaveBeenCalled();
  });
});

describe("whose sign-in a site session holds", () => {
  const ada = {
    email: "ada@example.com"
  } satisfies SiteAccount;
  const grace = {
    email: "grace@example.com"
  } satisfies SiteAccount;

  function signedIn() {
    return {
      sealedAt: Date.now(),
      cookies: [TOKEN]
    } satisfies KeptSession;
  }

  it("is asked of the site once, and then kept with the sign-in", async () => {
    const readAccount = vi.fn(() => Promise.resolve(ada));
    const { session, store } = sessionWith({
      kept: signedIn(),
      readAccount
    });
    expect(await Promise.all([session.account(), session.account()])).toEqual([ada, ada]);
    expect(await session.account()).toEqual(ada);
    expect(readAccount).toHaveBeenCalledTimes(1);
    expect(await store.load()).toMatchObject({
      cookies: [TOKEN],
      account: ada
    });
    await session.forget();
    expect(await session.account()).toBeUndefined();
  });

  it("is read with a new sign-in, by the way that one is asked", async () => {
    const { session, store } = sessionWith({
      kept: {
        ...signedIn(),
        account: ada
      },
      readAccount: async asker => ({ email: await asker.cookie("page") })
    });
    await session.adopt({
      ...signedInWith(OTHER_TOKEN),
      openAsker: () =>
        Promise.resolve({
          ...session,
          cookie: () => Promise.resolve(grace.email)
        })
    });
    expect(await session.account()).toEqual(grace);
    expect(store.save).toHaveBeenCalledTimes(1);
  });

  it("is unknown, never the one before, when the site does not say, and nobody is signed out for it", async () => {
    const { session } = sessionWith({
      kept: {
        ...signedIn(),
        account: ada
      },
      async readAccount(asker) {
        await asker.forget();
        throw new Error("status 401");
      }
    });
    await session.adopt(signedInWith(OTHER_TOKEN));
    expect(await session.account()).toBeUndefined();
    expect(await session.cookie(TOKEN.name)).toBe(OTHER_TOKEN.value);
  });

  it("is not put on somebody who signs in while the site answers", async () => {
    const readAccount = vi.fn(() => Promise.resolve(grace));
    const { session } = sessionWith({
      kept: signedIn(),
      readAccount
    });
    readAccount.mockImplementationOnce(async () => {
      await session.adopt(signedInWith(OTHER_TOKEN));
      return ada;
    });
    expect(await session.account()).toEqual(grace);
  });
});
