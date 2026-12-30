import { describe, expect, it, vi } from "vitest";

import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { DAY_MS } from "@/shared/src/node/files/json-file.ts";

import { createSiteSession } from "./site-session.ts";
import type { KeptSession, SiteCookie } from "./site-session.ts";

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

function sessionWith({ kept, setCookies = [] }: { kept?: KeptSession; setCookies?: readonly string[] }) {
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
    expect(await session.cookie(TOKEN.name)).toBe(TOKEN.value);
    expect(store.save).not.toHaveBeenCalled();
    expect(forget).not.toHaveBeenCalled();
  });

  it("goes on in memory where the sign-in cannot be sealed, and forgets it when told to", async () => {
    const { session, store } = sessionWith({});
    store.save.mockRejectedValueOnce(new Error("no safe place"));
    await session.adopt(signedInWith(TOKEN));
    expect(await session.isSignedIn()).toBe(true);
    await session.forget();
    expect(await session.isSignedIn()).toBe(false);
  });
});
