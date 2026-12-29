import { describe, expect, it } from "vitest";

import { decodeWav } from "@/shared/src/audio/index.ts";
import { TONE_MP3_BASE64 } from "@/shared/src/audio/tone-fixture.ts";
import type { ServerVoice } from "@/shared/src/node/narration/voice-lists/server-voice.ts";

import { createChatGptClient } from "./client.ts";
import type { ChatGptAnswer } from "./page.ts";
import { accountVoices } from "./voices.ts";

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

const SIGNED_IN = accountVoices({
  kind: "answered",
  voice: COVE
});

describe("ChatGPT's voice", () => {
  it("is the one set in the account, in ChatGPT's own words", () => {
    expect(SIGNED_IN).toEqual([
      {
        serverId: "cove",
        shortName: "chatgpt-account",
        displayName: "Cove",
        locale: "mul",
        description: "Composed and direct · American"
      }
    ]);
    expect(accountVoices({ kind: "answered" })).toMatchObject([{ displayName: "ChatGPT" }]);
  });

  it("reads a text, and is named anew when another voice was set in ChatGPT", async () => {
    const voices = storeWith(SIGNED_IN);
    const outcome = await clientWith({
      voices,
      answer: {
        kind: "answered",
        voice: SOL,
        audio: TONE_MP3_BASE64
      }
    }).synthesize({ text: "Hello there" });
    expect(outcome.kind === "spoken" && outcome.words.map(word => word.text)).toEqual(["Hello", "there"]);
    expect(outcome.kind === "spoken" && decodeWav(outcome.audio).channels).toBe(1);
    expect(await voices.load()).toMatchObject([
      {
        shortName: "chatgpt-account",
        displayName: "Sol"
      }
    ]);
  });

  it("says to sign in before and after a sign-in is there, and why a text failed", async () => {
    const signedOut = {
      kind: "failed",
      reason: "Sign in to OpenAI to use its voices"
    };
    const neverSignedIn = clientWith({
      voices: storeWith(undefined),
      answer: undefined
    });
    expect(await neverSignedIn.voiceList()).toEqual(signedOut);
    expect(await neverSignedIn.synthesize({ text: "Hello" })).toEqual(signedOut);
    expect(
      await clientWith({
        voices: storeWith(SIGNED_IN),
        answer: {
          kind: "signedOut"
        }
      }).synthesize({ text: "Hello" })
    ).toEqual(signedOut);
    expect(
      await clientWith({
        voices: storeWith(SIGNED_IN),
        answer: {
          kind: "failed",
          reason: "status 429"
        }
      }).synthesize({ text: "Hello" })
    ).toMatchObject({ reason: expect.stringContaining("status 429") });
  });
});
