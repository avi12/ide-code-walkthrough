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
    expect(await client.voiceList()).toEqual({
      kind: "failed",
      reason: expect.stringContaining("503")
    });
    expect(await client.voiceList()).toMatchObject({
      kind: "voices",
      voices: [{ shortName: "en-US-AriaNeural" }]
    });
    expect(await start().voiceList()).toMatchObject({ kind: "voices" });
    expect(fetchVoiceText).toHaveBeenCalledTimes(2);
  });

  it("parses the voice list", () => {
    const body = '[{"ShortName":"en-US-AriaNeural","Locale":"en-US","Gender":"Female","FriendlyName":"Aria"},{"x":1}]';
    expect(parseVoiceList(body)).toEqual({
      ok: true,
      value: [
        {
          serverId: "en-US-AriaNeural",
          shortName: "en-US-AriaNeural",
          locale: "en-US",
          gender: "Female"
        }
      ]
    });
    expect(parseVoiceList("{}").ok).toBe(false);
    expect(parseVoiceList("<html>").ok).toBe(false);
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
    expect(list.ok && list.value.map(({ description }) => description)).toEqual(["Positive · Confident", undefined]);
  });

  it("keeps a listed voice whose gender it does not know", () => {
    expect(parseVoiceList('[{"ShortName":"en-US-AvaNeural","Locale":"en-US","Gender":"Neutral"}]')).toEqual({
      ok: true,
      value: [
        {
          serverId: "en-US-AvaNeural",
          shortName: "en-US-AvaNeural",
          locale: "en-US",
          gender: undefined
        }
      ]
    });
  });
});
