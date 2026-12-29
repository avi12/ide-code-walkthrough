import { describe, expect, it } from "vitest";

import { bytesToBase64 } from "@/shared/src/audio/base64.ts";
import { decodeWav } from "@/shared/src/audio/index.ts";
import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import { NORMAL_RATE, SynthesisKind, VoiceListKind } from "@/shared/src/narration/index.ts";
import { createSpeechEngine } from "@/shared/src/node/narration/engine.ts";
import { spreadWords } from "@/shared/src/node/narration/spoken-wav.ts";
import type { ServerVoice } from "@/shared/src/node/narration/voice-lists/server-voice.ts";
import { serverVoiceSchema } from "@/shared/src/node/narration/voice-lists/server-voice.ts";

import { createClaudeClient } from "./client.ts";
import { ClaudeAnswerKind } from "./page.ts";
import type { ClaudeAnswer } from "./page.ts";
import { claudeVoicesFrom } from "./voices.ts";

// A packet of silence: Opus's own "empty frame" bytes decode to 20 ms
const SILENT_PACKET = bytesToBase64(new Uint8Array([0xf8, 0xff, 0xfe]));

const AIRY = serverVoiceSchema.parse({
  serverId: "airy",
  shortName: "claude-airy",
  displayName: "Airy",
  locale: "en",
  gender: "Female"
});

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

function clientWith({ answer, voices }: { answer: ClaudeAnswer | undefined; voices: ReturnType<typeof storeWith> }) {
  return createClaudeClient({
    voices,
    ask: () => Promise.resolve(answer)
  });
}

describe("Claude's voices", () => {
  it("lists nothing while signed out, and its own list once signed in", async () => {
    expect(
      (
        await clientWith({
          voices: storeWith(undefined),
          answer: undefined
        }).voiceList()
      ).kind
    ).toBe(VoiceListKind.FAILED);
    expect(
      await clientWith({
        voices: storeWith([AIRY]),
        answer: undefined
      }).voiceList()
    ).toEqual({
      kind: VoiceListKind.VOICES,
      voices: [AIRY]
    });
  });

  it("reads each voice once from what claude.ai tells its apps, under its language", () => {
    const languages = [
      {
        code: "en",
        voices: [
          {
            id: "airy",
            displayName: "Airy",
            gender: "female"
          },
          null
        ]
      },
      null,
      {
        code: "he",
        voices: [
          {
            id: "he-a",
            displayName: "Noa",
            gender: undefined
          },
          {
            id: "airy",
            displayName: "Airy",
            gender: undefined
          }
        ]
      }
    ];
    expect(claudeVoicesFrom(languages)).toEqual([
      AIRY,
      {
        serverId: "he-a",
        shortName: "claude-he-a",
        displayName: "Noa",
        locale: "he"
      }
    ]);
    expect(claudeVoicesFrom([])).toBeUndefined();
    expect(
      claudeVoicesFrom([
        {
          code: "none",
          voices: []
        }
      ])
    ).toBeUndefined();
  });

  it("spreads the words of a text over the time by their letters", () => {
    const words = spreadWords({
      text: "ab cdef",
      durationTicks: 600
    });
    expect(words).toEqual([
      {
        offsetTicks: 0,
        durationTicks: 200,
        text: "ab",
        chunkOffset: 0
      },
      {
        offsetTicks: 200,
        durationTicks: 400,
        text: "cdef",
        chunkOffset: 3
      }
    ]);
  });

  it("says to sign in with no list, and refuses a voice that is not Claude's", async () => {
    const request = {
      text: "Hello",
      voice: AIRY.shortName,
      rate: NORMAL_RATE
    };
    expect(
      await clientWith({
        voices: storeWith(undefined),
        answer: {
          kind: ClaudeAnswerKind.SIGNED_OUT
        }
      }).synthesize(request)
    ).toMatchObject({ kind: "failed" });
    expect(
      await clientWith({
        voices: storeWith([AIRY]),
        answer: undefined
      }).synthesize({
        ...request,
        voice: brand<VoiceName>("en-US-AriaNeural")
      })
    ).toMatchObject({ kind: "refused" });
  });

  it("says why a text failed: a signed-out session, a robot check or a close with no sound", async () => {
    const request = {
      text: "Hello",
      voice: AIRY.shortName,
      rate: NORMAL_RATE
    };
    async function reasonOf(answer: ClaudeAnswer) {
      const outcome = await clientWith({
        voices: storeWith([AIRY]),
        answer
      }).synthesize(request);
      return outcome.kind === SynthesisKind.FAILED ? outcome.reason : outcome.kind;
    }
    expect(await reasonOf({ kind: ClaudeAnswerKind.SIGNED_OUT })).toContain("Sign in");
    expect(await reasonOf({ kind: ClaudeAnswerKind.CHALLENGED })).toContain("robot");
    expect(
      await reasonOf({
        kind: ClaudeAnswerKind.SPOKEN,
        packets: [],
        closeCode: 1003
      })
    ).toContain("1003");
  });

  it("speaks a text in a page and returns one WAV clip", async () => {
    const engine = createSpeechEngine(
      createClaudeClient({
        voices: storeWith([AIRY]),
        ask: () =>
          Promise.resolve({
            kind: ClaudeAnswerKind.SPOKEN,
            packets: Array.from({ length: 5 }, () => SILENT_PACKET),
            closeCode: 1000
          })
      })
    );
    const outcome = await engine.speak({
      request: {
        text: "Hello there",
        voice: AIRY.shortName,
        rate: NORMAL_RATE
      }
    });
    expect(outcome.kind).toBe(SynthesisKind.SPOKEN);

    if (outcome.kind !== SynthesisKind.SPOKEN) {
      return;
    }

    expect(decodeWav(outcome.clip.audio)).toMatchObject({
      channels: 1,
      sampleRate: 48_000
    });
    expect(outcome.clip.words.map(word => word.text)).toEqual(["Hello", "there"]);
  });
});
