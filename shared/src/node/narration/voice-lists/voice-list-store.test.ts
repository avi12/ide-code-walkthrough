import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import { createVoiceCatalog } from "@/shared/src/narration/speech/voice-catalog.ts";
import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { GOOGLE_VOICES } from "@/shared/src/testing/google-voices.ts";
import { DAY_MS, MINUTE_MS } from "@/shared/src/time.ts";

import { createVoiceListStore, spokenVoice } from "./voice-list-store.ts";

type Fetch = Parameters<typeof createVoiceListStore>[0]["fetch"];

describe("the kept list", () => {
  let folder = "";
  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "google-voices-"));
    vi.useFakeTimers({ toFake: ["Date"] });
  });
  afterEach(async () => {
    vi.useRealTimers();
    await rm(folder, {
      recursive: true,
      force: true
    });
  });

  function storeWith(fetch: Fetch) {
    return createVoiceListStore({
      provider: VoiceProvider.GOOGLE,
      file: path.join(folder, "voices.json"),
      fetch
    });
  }

  function publicStore({
    fetchPublic,
    fetch = () => Promise.resolve(undefined)
  }: {
    fetchPublic: Fetch;
    fetch?: Fetch;
  }) {
    return createVoiceListStore({
      provider: VoiceProvider.GOOGLE,
      file: path.join(folder, "voices.json"),
      fetch,
      fetchPublic
    });
  }

  const publicVoices = GOOGLE_VOICES.slice(1, 3);

  it("starts with the one the company shows to anybody, asked for once", async () => {
    const fetchPublic = vi.fn<Fetch>(() => Promise.resolve(publicVoices));
    const store = publicStore({ fetchPublic });
    expect(await Promise.all([store.load(), store.load()])).toEqual([publicVoices, publicVoices]);
    expect(fetchPublic).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 31 * DAY_MS);
    await store.load();
    await vi.waitFor(() => expect(fetchPublic).toHaveBeenCalledTimes(2));
  });

  it("asks for the public one again a minute after it could not be had", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchPublic = vi.fn<Fetch>(() => Promise.resolve(publicVoices));
    fetchPublic.mockRejectedValueOnce(new Error("offline"));
    const store = publicStore({ fetchPublic });
    expect(await store.load()).toBeUndefined();
    expect(await store.load()).toBeUndefined();
    expect(fetchPublic).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + MINUTE_MS);
    expect(await store.load()).toEqual(publicVoices);
    warn.mockRestore();
  });

  it("keeps an account's list rather than the public one, also after the sign-out", async () => {
    const fetchPublic = vi.fn<Fetch>(() => Promise.resolve(publicVoices));
    const fetch = vi.fn<Fetch>(() => Promise.resolve(undefined));
    const store = publicStore({
      fetchPublic,
      fetch
    });
    expect(await store.load()).toEqual(publicVoices);
    await store.keep(GOOGLE_VOICES);
    await store.signedOut();
    vi.setSystemTime(Date.now() + 31 * DAY_MS);
    await store.load();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(await store.load()).toEqual(GOOGLE_VOICES);
    expect(fetchPublic).toHaveBeenCalledTimes(1);
  });

  it("is not given while nobody is signed in to a company that needs it", async () => {
    let isSignedIn = true;
    const store = createVoiceListStore({
      provider: VoiceProvider.CLAUDE,
      file: path.join(folder, "voices.json"),
      isSignedIn: () => Promise.resolve(isSignedIn),
      fetch: () => Promise.resolve(undefined)
    });
    await store.keep(GOOGLE_VOICES);
    expect(await store.load()).toEqual(GOOGLE_VOICES);
    expect(await store.hasExpired()).toBe(false);
    isSignedIn = false;
    expect(await store.load()).toBeUndefined();
    expect(await store.hasExpired()).toBe(true);
    await store.signedOut();
    expect(await store.hasExpired()).toBe(false);
    isSignedIn = true;
    expect(await store.load()).toBeUndefined();
  });

  it("stays after a sign-out where the voices speak for anybody", async () => {
    const store = storeWith(() => Promise.resolve(undefined));
    await store.keep(GOOGLE_VOICES);
    await store.signedOut();
    expect(await store.load()).toEqual(GOOGLE_VOICES);
    vi.setSystemTime(Date.now() + 31 * DAY_MS);
    await store.load();
    expect(await store.load()).toEqual(GOOGLE_VOICES);
  });

  it("is empty until a sign-in, then asks again only after a month and replaces the list", async () => {
    const fetch = vi.fn<Fetch>(() => Promise.resolve(GOOGLE_VOICES.slice(0, 1)));
    const store = storeWith(fetch);
    expect(await store.load()).toBeUndefined();
    await store.keep(GOOGLE_VOICES);
    vi.setSystemTime(Date.now() + 29 * DAY_MS);
    expect(await store.load()).toEqual(GOOGLE_VOICES);
    expect(fetch).not.toHaveBeenCalled();
    vi.setSystemTime(Date.now() + 2 * DAY_MS);
    expect(await store.load()).toEqual(GOOGLE_VOICES);
    await vi.waitFor(async () => expect(await store.load()).toHaveLength(1));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("listens once to each voice without words, and keeps what it heard when the list is fetched again", async () => {
    const hearAccent = vi.fn(() => Promise.resolve("british" as const));
    const store = createVoiceListStore({
      provider: VoiceProvider.GOOGLE,
      file: path.join(folder, "voices.json"),
      fetch: () => Promise.resolve(GOOGLE_VOICES),
      hearAccent
    });
    await store.keep(GOOGLE_VOICES);
    const voices = await store.load();
    expect(voices?.map(({ accent }) => accent)).toEqual(["british", undefined, undefined, "british"]);
    await store.keep(GOOGLE_VOICES);
    expect(await store.load()).toEqual(voices);
    expect(hearAccent).toHaveBeenCalledTimes(2);
  });

  it("does not come back when it is forgotten while its voices are listened to", async () => {
    const opened: (() => void)[] = [];
    const gate = new Promise<void>(resolve => {
      opened.push(resolve);
    });
    const hearAccent = vi.fn(async () => {
      await gate;
      return "british" as const;
    });
    const store = createVoiceListStore({
      provider: VoiceProvider.CLAUDE,
      file: path.join(folder, "voices.json"),
      isSignedIn: () => Promise.resolve(true),
      fetch: () => Promise.resolve(GOOGLE_VOICES),
      hearAccent
    });
    const keeping = store.keep(GOOGLE_VOICES);
    await vi.waitFor(() => expect(hearAccent).toHaveBeenCalled());
    await store.signedOut();
    opened[0]?.();
    await keeping;
    expect(await store.load()).toBeUndefined();
  });

  it("stays when the company cannot be asked, and rests a day before the next try", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetch = vi.fn<Fetch>(() => Promise.reject(new Error("offline")));
    const store = storeWith(fetch);
    await store.keep(GOOGLE_VOICES);
    vi.setSystemTime(Date.now() + 31 * DAY_MS);
    await store.load();
    expect(await store.load()).toEqual(GOOGLE_VOICES);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 2 * DAY_MS);
    await store.load();
    expect(fetch).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});

describe("the voice that speaks", () => {
  function spokenFor({ name, voices }: { name: string; voices: typeof GOOGLE_VOICES | undefined }) {
    return spokenVoice({
      voices,
      name: brand<VoiceName>(name)
    });
  }

  it("is the saved one, or the one the pickers show in its place", () => {
    const [, second] = GOOGLE_VOICES;
    expect(
      spokenFor({
        name: second?.shortName ?? "",
        voices: GOOGLE_VOICES
      })
    ).toEqual(second);
    const { firstVoiceOf } = createVoiceCatalog({
      voices: GOOGLE_VOICES,
      signedIn: []
    });
    const replacement = spokenFor({
      name: "google-Gone",
      voices: GOOGLE_VOICES
    });
    expect(replacement?.shortName).toBe(firstVoiceOf("google"));
  });

  it("is none without a list", () => {
    expect(
      spokenFor({
        name: "google-Orbit",
        voices: undefined
      })
    ).toBeUndefined();
  });
});
