import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DAY_MS } from "@/shared/src/node/files/json-file.ts";
import { GOOGLE_VOICES } from "@/shared/src/testing/google-voices.ts";

import { listsFor, mergeLists } from "./voice-list.ts";
import { createGoogleVoiceStore } from "./voice-store.ts";
import type { GoogleVoiceSource } from "./voice-store.ts";

/** One list as Gemini's page answers it. */
function answer(voices: readonly (readonly unknown[])[]) {
  return JSON.stringify([
    ["wrb.fr", "ehqUIc", JSON.stringify([voices]), null, null, null, "generic"],
    ["di", 42]
  ]);
}
function entry({ id, name, description = "" }: { id: string; name: string; description?: string }) {
  return [id, "en", name, description, ["Hi"], "male", "Bye", false, false];
}
const orbit = entry({
  id: "orbit",
  name: "Orbit",
  description: "Energetic · Deeper voice"
});
const glow = entry({
  id: "E5",
  name: "Glow"
});

describe("Google's own list", () => {
  it("asks for every voice, and in English for the accents too", () => {
    expect(listsFor("en")).toEqual([
      ["en", true],
      ["en-US", true]
    ]);
    expect(listsFor("he")).toEqual([["he", true]]);
  });

  it("lists each voice once, with all that Google says of it", () => {
    const british = entry({
      id: "orbit",
      name: "Orbit",
      description: "British Accent · Deeper voice"
    });
    expect(mergeLists([answer([orbit, glow]), answer([glow, british])])).toEqual([
      {
        serverId: "orbit",
        shortName: "google-Orbit",
        locale: "mul",
        gender: "Male",
        description: "Energetic · Deeper voice · British Accent"
      },
      {
        serverId: "E5",
        shortName: "google-Glow",
        locale: "mul",
        gender: "Male"
      }
    ]);
  });

  it("leaves out an entry of another shape, and takes no half of a list", () => {
    expect(mergeLists([answer([["id only"], orbit])])).toHaveLength(1);
    expect(mergeLists([answer([orbit]), ""])).toBeUndefined();
    expect(mergeLists([])).toBeUndefined();
  });
});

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

  function storeWith(fetch: GoogleVoiceSource["fetch"]) {
    return createGoogleVoiceStore({
      file: path.join(folder, "voices.json"),
      source: {
        signIn: () => Promise.resolve(GOOGLE_VOICES),
        fetch
      }
    });
  }

  it("is empty until a sign-in, then asks Google again only after a month and replaces the list", async () => {
    const fetch = vi.fn<GoogleVoiceSource["fetch"]>(() => Promise.resolve(GOOGLE_VOICES.slice(0, 1)));
    const store = storeWith(fetch);
    expect(await store.load()).toBeUndefined();
    await store.signIn();
    vi.setSystemTime(Date.now() + 29 * DAY_MS);
    expect(await store.load()).toEqual(GOOGLE_VOICES);
    expect(fetch).not.toHaveBeenCalled();
    vi.setSystemTime(Date.now() + 2 * DAY_MS);
    expect(await store.load()).toEqual(GOOGLE_VOICES);
    await vi.waitFor(async () => expect(await store.load()).toHaveLength(1));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("stays when Google cannot be asked, and rests a day before the next try", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetch = vi.fn<GoogleVoiceSource["fetch"]>(() => Promise.reject(new Error("offline")));
    const store = storeWith(fetch);
    await store.signIn();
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
