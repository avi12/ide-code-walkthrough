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
  it("takes the languages of a voice from the lists it is in", () => {
    expect(listsFor("en").lists).toEqual([["en"], []]);
    expect(
      mergeLists({
        answers: [answer([orbit, glow]), answer([orbit])],
        locale: "en"
      })
    ).toEqual([
      {
        serverId: "orbit",
        shortName: "google-Orbit",
        locale: "mul",
        gender: "Male",
        description: "Energetic · Deeper voice"
      },
      {
        serverId: "E5",
        shortName: "google-Glow",
        locale: "en",
        gender: "Male"
      }
    ]);
  });

  it("describes the voices in the listener's language", () => {
    const hebrew = entry({
      id: "orbit",
      name: "Orbit",
      description: "אנרגטי"
    });
    expect(listsFor("he").lists).toEqual([["he"], ["en"]]);
    expect(
      mergeLists({
        answers: [answer([hebrew]), answer([orbit, glow])],
        locale: "he"
      })?.map(({ locale, description }) => [locale, description])
    ).toEqual([
      ["mul", "אנרגטי"],
      ["en", undefined]
    ]);
  });

  it("leaves out an entry of another shape, and takes no half of a list", () => {
    expect(
      mergeLists({
        answers: [answer([["id only"], orbit]), answer([orbit])],
        locale: "en"
      })
    ).toHaveLength(1);
    expect(
      mergeLists({
        answers: [answer([orbit]), ""],
        locale: "en"
      })
    ).toBeUndefined();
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
