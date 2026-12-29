import { describe, expect, it } from "vitest";

import { decodeWav } from "@/shared/src/audio/index.ts";
import { TONE_MP3_BASE64 } from "@/shared/src/audio/tone-fixture.ts";
import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import type { ServerVoice } from "@/shared/src/node/narration/voice-lists/server-voice.ts";

import { createChatGptClient } from "./client.ts";
import type { ChatGptAnswer } from "./page.ts";
import { chatGptVoicesFrom } from "./voices.ts";

const COVE = {
  voice: "cove",
  name: "Cove",
  description: "Composed and direct",
  accent: "American"
};
const SOL = {
  voice: "glimmer",
  name: "Sol"
};

function storeWith(kept: ServerVoice[] | undefined) {
  let voices = kept;
  return {
    load: () => Promise.resolve(voices),
    keep(next: ServerVoice[]) {
      voices = next;
      return Promise.resolve();
    }
  };
}

function clientWith({ answer, voices }: { answer: ChatGptAnswer | undefined; voices: ReturnType<typeof storeWith> }) {
  return createChatGptClient({
    voices,
    ask: () => Promise.resolve(answer)
  });
}

const SIGNED_IN = chatGptVoicesFrom({
  kind: "answered",
  voices: [COVE, SOL],
  selected: "cove"
});

describe("ChatGPT's voices", () => {
  it("lists all the account's voices, in ChatGPT's own words", () => {
    expect(SIGNED_IN).toEqual([
      {
        serverId: "cove",
        shortName: "chatgpt-cove",
        displayName: "Cove",
        locale: "mul",
        description: "Composed and direct · American"
      },
      {
        serverId: "glimmer",
        shortName: "chatgpt-glimmer",
        displayName: "Sol",
        locale: "mul"
      }
    ]);
  });

  it("reads a text in the picked voice, telling the page to switch the account to it", async () => {
    const asked: {
      text: string;
      voice: string;
    }[] = [];
    const outcome = await createChatGptClient({
      voices: storeWith(SIGNED_IN),
      ask(request) {
        asked.push(request);
        return Promise.resolve({
          kind: "answered",
          voices: [COVE, SOL],
          selected: "glimmer",
          audio: TONE_MP3_BASE64
        });
      }
    }).synthesize({
      text: "Hello there",
      voice: brand<VoiceName>("chatgpt-glimmer")
    });
    expect(asked).toEqual([
      {
        text: "Hello there",
        voice: "glimmer"
      }
    ]);
    expect(outcome.kind === "spoken" && outcome.words.map(word => word.text)).toEqual(["Hello", "there"]);
    expect(outcome.kind === "spoken" && decodeWav(outcome.audio).channels).toBe(1);
  });

  it("refuses a voice that is not one of ChatGPT's", async () => {
    const outcome = await clientWith({
      voices: storeWith(SIGNED_IN),
      answer: undefined
    }).synthesize({
      text: "Hello",
      voice: brand<VoiceName>("chatgpt-nope")
    });
    expect(outcome).toMatchObject({
      kind: "refused",
      reason: expect.stringContaining("chatgpt-nope")
    });
  });

  it("says to sign in before and after a sign-in is there, and why a text failed", async () => {
    const signedOut = {
      kind: "failed",
      reason: "Sign in to OpenAI to use its voices"
    };
    const picked = brand<VoiceName>("chatgpt-cove");
    const neverSignedIn = clientWith({
      voices: storeWith(undefined),
      answer: undefined
    });
    expect(await neverSignedIn.voiceList()).toEqual(signedOut);
    expect(
      await neverSignedIn.synthesize({
        text: "Hello",
        voice: picked
      })
    ).toEqual(signedOut);
    expect(
      await clientWith({
        voices: storeWith(SIGNED_IN),
        answer: {
          kind: "signedOut"
        }
      }).synthesize({
        text: "Hello",
        voice: picked
      })
    ).toEqual(signedOut);
    expect(
      await clientWith({
        voices: storeWith(SIGNED_IN),
        answer: {
          kind: "failed",
          reason: "status 429"
        }
      }).synthesize({
        text: "Hello",
        voice: picked
      })
    ).toMatchObject({ reason: expect.stringContaining("status 429") });
  });
});
