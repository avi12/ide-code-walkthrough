import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VoiceProvider } from "@/shared/src/narration/speech/voice-provider.ts";
import { DAY_MS } from "@/shared/src/node/files/json-file.ts";
import { GOOGLE_VOICES } from "@/shared/src/testing/google-voices.ts";

import { createVoiceListStore } from "./voice-list-store.ts";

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
    isSignedIn = false;
    expect(await store.load()).toBeUndefined();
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
