import { describe, expect, it } from "vitest";

import { decodeWav } from "@/shared/src/audio/index.ts";
import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import { ClaudeVoice, RATE_NORMAL, SynthesisKind, VoiceListKind } from "@/shared/src/narration/index.ts";
import { createClaudeEngine } from "@/shared/src/node/narration/engine.ts";

import { createClaudeClient, spreadWords } from "./client.ts";
import type { ClaudeSocket } from "./client.ts";
import { createSessionStore } from "./session-store.ts";
import type { SessionStore } from "./session-store.ts";
import { chooseOrganization } from "./session.ts";

// A packet of silence: Opus's own "empty frame" bytes decode to 20 ms
const SILENT_PACKET = new Uint8Array([0xf8, 0xff, 0xfe]);
const SESSION = {
  cookie: "a=b",
  userAgent: "test"
};

function storeWith(session: typeof SESSION | undefined) {
  return {
    load: () => Promise.resolve(session),
    save: () => Promise.resolve(),
    forget: () => Promise.resolve()
  } satisfies SessionStore;
}

function fakeSocket({ isComplete = true }: { isComplete?: boolean } = {}) {
  const listeners: {
    open?: () => void;
    text?: (text: string) => void;
    binary?: (bytes: Uint8Array) => void;
  } = {};
  const sent: string[] = [];
  const socket = {
    onOpen(listener) {
      listeners.open = listener;
      queueMicrotask(listener);
    },
    onText(listener) {
      listeners.text = listener;
    },
    onBinary(listener) {
      listeners.binary = listener;
    },
    onError() {},
    onClose() {},
    send(text) {
      sent.push(text);

      const isEnd = text.includes("close_stream") && isComplete;
      if (isEnd) {
        for (let packet = 0; packet < 5; packet += 1) {
          listeners.binary?.(SILENT_PACKET);
        }
        listeners.text?.(
          JSON.stringify({
            type: "SpeechComplete",
            audio_sent_ms: 100
          })
        );
      }
    },
    close() {}
  } satisfies ClaudeSocket;
  return {
    socket,
    sent
  };
}

describe("Claude's voices", () => {
  it("lists nothing while signed out, and five voices once signed in", async () => {
    expect(
      (
        await createClaudeClient({
          store: storeWith(undefined),
          findOrganization: () => Promise.resolve(undefined)
        }).voiceList()
      ).kind
    ).toBe(VoiceListKind.FAILED);
    const listed = await createClaudeClient({ store: storeWith(SESSION) }).voiceList();
    expect(listed.kind === VoiceListKind.VOICES && listed.voices.length).toBe(5);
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

  it("refuses a voice that is not Claude's, and says to sign in when there is no session", async () => {
    const client = createClaudeClient({
      store: storeWith(undefined),
      findOrganization: () => Promise.resolve(undefined)
    });
    const request = {
      text: "Hello",
      voice: brand<VoiceName>(ClaudeVoice.AIRY),
      rate: RATE_NORMAL
    };
    expect(await client.synthesize(request)).toMatchObject({ kind: "failed" });
    expect(
      await client.synthesize({
        ...request,
        voice: brand<VoiceName>("en-US-AriaNeural")
      })
    ).toMatchObject({
      kind: "refused"
    });
  });

  it("is a store that says undefined for a file that is not there", async () => {
    expect(await createSessionStore("Z:/nowhere/claude.dpapi").load()).toBeUndefined();
  });

  it("takes the one organization that chats, and of several only the one claude.ai was left on", () => {
    const home = {
      uuid: "00000000-0000-4000-8000-000000000001",
      capabilities: ["chat"]
    };
    const work = {
      uuid: "00000000-0000-4000-8000-000000000002",
      capabilities: ["chat"]
    };
    const api = {
      uuid: "00000000-0000-4000-8000-000000000003",
      capabilities: ["api"]
    };
    expect(
      chooseOrganization({
        organizations: [api, home],
        cookie: "a=b"
      })
    ).toBe(home.uuid);
    expect(
      chooseOrganization({
        organizations: [home, work],
        cookie: "a=b"
      })
    ).toBeUndefined();
    expect(
      chooseOrganization({
        organizations: [home, work],
        cookie: `a=b; lastActiveOrg=${work.uuid}`
      })
    ).toBe(work.uuid);
  });

  it("speaks a text over the socket and returns one WAV clip", async () => {
    const { socket, sent } = fakeSocket();
    const engine = createClaudeEngine({
      store: storeWith(SESSION),
      openSocket: () => socket,
      findOrganization: () => Promise.resolve("00000000-0000-4000-8000-000000000000")
    });
    const outcome = await engine.speak({
      request: {
        text: "Hello there",
        voice: brand<VoiceName>(ClaudeVoice.AIRY),
        rate: RATE_NORMAL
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
    expect(sent[0]).toContain("Hello there");
    expect(sent[1]).toContain("close_stream");
  });
});
