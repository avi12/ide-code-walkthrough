import { describe, expect, it } from "vitest";

import { base64ToBytes, decodeWav } from "@/shared/src/audio/index.ts";
import { TONE_MP3_BASE64 } from "@/shared/src/audio/tone-fixture.ts";
import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import { ACCOUNT_VOICE } from "@/shared/src/narration/index.ts";
import { serverVoiceIdSchema } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import type { ServerVoice } from "@/shared/src/node/narration/voice-lists/server-voice.ts";

import { createChatGptClient } from "./client.ts";
import type { ChatGptAnswer, ChatGptRequest } from "./service.ts";
import { chatGptVoicesFrom } from "./voices.ts";

const COVE = {
  voice: serverVoiceIdSchema.parse("cove"),
  name: "Cove",
  description: "Composed and direct",
  accent: "American"
};
const SOL = {
  voice: serverVoiceIdSchema.parse("glimmer"),
  name: "Sol"
};

function storeWith(kept: ServerVoice[] | undefined) {
  let voices = kept;
  return {
    load: () => Promise.resolve(voices),
    hasExpired: () => Promise.resolve(voices !== undefined),
    keep(next: ServerVoice[]) {
      voices = next;
      return Promise.resolve();
    }
  };
}

function clientWith({ answer, voices }: { answer?: ChatGptAnswer; voices: ReturnType<typeof storeWith> }) {
  return createChatGptClient({
    voices,
    ask: () => (answer === undefined ? Promise.reject(new Error("nothing was to be asked")) : Promise.resolve(answer))
  });
}

const SIGNED_IN = chatGptVoicesFrom({
  voices: [COVE, SOL],
  accountVoice: COVE.voice
});

describe("ChatGPT's voices", () => {
  it("lists all the account's voices, in ChatGPT's own words", () => {
    expect(SIGNED_IN).toEqual([
      {
        serverId: "cove",
        shortName: "chatgpt-cove",
        displayName: "Cove",
        locale: "mul",
        description: "Composed and direct · American",
        isAccountVoice: true
      },
      {
        serverId: "glimmer",
        shortName: "chatgpt-glimmer",
        displayName: "Sol",
        locale: "mul"
      }
    ]);
  });

  it("reads a text in the picked voice, telling the service to switch the account to it", async () => {
    const asked: ChatGptRequest[] = [];
    const outcome = await createChatGptClient({
      voices: storeWith(SIGNED_IN),
      ask(request) {
        asked.push(request);
        return Promise.resolve({
          kind: "answered",
          voices: [COVE, SOL],
          accountVoice: SOL.voice,
          audio: base64ToBytes(TONE_MP3_BASE64)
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

  it("never sets a voice the listener did not pick, and shows the one the account has", async () => {
    for (const saved of [ACCOUNT_VOICE, brand<VoiceName>("chatgpt-gone")]) {
      const voices = storeWith(SIGNED_IN);
      const asked: object[] = [];
      await createChatGptClient({
        voices,
        ask(request) {
          asked.push(request);
          return Promise.resolve({
            kind: "answered",
            voices: [COVE, SOL],
            accountVoice: SOL.voice,
            audio: base64ToBytes(TONE_MP3_BASE64)
          });
        }
      }).synthesize({
        text: "Hello",
        voice: saved
      });
      expect(asked).toEqual([{ text: "Hello" }]);
      const kept = await voices.load();
      expect(kept?.filter(({ isAccountVoice }) => isAccountVoice).map(({ displayName }) => displayName)).toEqual([
        "Sol"
      ]);
    }
  });

  it("stops listing a voice that ChatGPT no longer has", async () => {
    const voices = storeWith(SIGNED_IN);
    await clientWith({
      voices,
      answer: {
        kind: "answered",
        voices: [COVE],
        accountVoice: COVE.voice,
        audio: base64ToBytes(TONE_MP3_BASE64)
      }
    }).synthesize({
      text: "Hello",
      voice: brand<VoiceName>("chatgpt-glimmer")
    });
    const kept = await voices.load();
    expect(kept?.map(({ displayName }) => displayName)).toEqual(["Cove"]);
  });

  it("says to sign in, that a sign-in has expired, and why a text failed", async () => {
    const picked = brand<VoiceName>("chatgpt-cove");
    const neverSignedIn = clientWith({
      voices: storeWith(undefined)
    });
    expect(await neverSignedIn.voiceList()).toBeUndefined();
    expect(
      await neverSignedIn.synthesize({
        text: "Hello",
        voice: picked
      })
    ).toEqual({
      kind: "failed",
      reason: "Sign in to OpenAI to use its voices"
    });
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
    ).toEqual({
      kind: "signInExpired",
      reason: "Your sign-in to OpenAI has expired"
    });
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
