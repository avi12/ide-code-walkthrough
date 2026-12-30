import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createEdgeClient } from "./client.ts";
import { createMicrosoftVoices, parseVoiceList } from "./voice-list.ts";
import type { FetchText } from "./voice-list.ts";

describe("Microsoft's voices", () => {
  let folder = "";
  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "microsoft-voices-"));
  });
  afterEach(async () => {
    await rm(folder, {
      recursive: true,
      force: true
    });
  });

  it("are asked for again after a failure, then kept for the next start too", async () => {
    const fetchVoiceText = vi.fn<FetchText>(() =>
      Promise.resolve({
        status: 200,
        body: '[{"ShortName":"en-US-AriaNeural","Locale":"en-US","Gender":"Female"}]'
      })
    );
    fetchVoiceText.mockResolvedValueOnce({
      status: 503,
      body: ""
    });
    function start() {
      return createEdgeClient({
        voices: createMicrosoftVoices({
          fetchVoiceText,
          file: path.join(folder, "voices.json")
        })
      });
    }
    const client = start();
    await expect(client.voiceList()).rejects.toThrow("503");
    const listed = {
      voices: [{ shortName: "en-US-AriaNeural" }],
      isSignedIn: false
    };
    expect(await client.voiceList()).toMatchObject(listed);
    expect(await start().voiceList()).toMatchObject(listed);
    expect(fetchVoiceText).toHaveBeenCalledTimes(2);
  });

  it("parses the voice list", () => {
    const body = '[{"ShortName":"en-US-AriaNeural","Locale":"en-US","Gender":"Female","FriendlyName":"Aria"},{"x":1}]';
    expect(parseVoiceList(body)).toEqual([
      {
        serverId: "en-US-AriaNeural",
        shortName: "en-US-AriaNeural",
        locale: "en-US",
        gender: "Female"
      }
    ]);
    expect(() => parseVoiceList("{}")).toThrow("not an array");
    expect(() => parseVoiceList("<html>")).toThrow("not an array");
  });

  it("describes a voice by the personalities Microsoft gives it", () => {
    const listed = {
      ShortName: "en-US-AriaNeural",
      Locale: "en-US",
      Gender: "Female"
    };
    const list = parseVoiceList(
      JSON.stringify([
        {
          ...listed,
          VoiceTag: {
            ContentCategories: ["News"],
            VoicePersonalities: ["Positive", "Confident"]
          }
        },
        {
          ...listed,
          VoiceTag: {
            VoicePersonalities: "Positive"
          }
        }
      ])
    );
    expect(list.map(({ description }) => description)).toEqual(["Positive · Confident", undefined]);
  });

  it("keeps a listed voice whose gender it does not know", () => {
    expect(parseVoiceList('[{"ShortName":"en-US-AvaNeural","Locale":"en-US","Gender":"Neutral"}]')).toEqual([
      {
        serverId: "en-US-AvaNeural",
        shortName: "en-US-AvaNeural",
        locale: "en-US",
        gender: undefined
      }
    ]);
  });
});
