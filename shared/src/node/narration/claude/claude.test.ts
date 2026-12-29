import { describe, expect, it } from "vitest";

import { decodeWav } from "@/shared/src/audio/index.ts";
import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import { NORMAL_RATE, SynthesisKind, VoiceListKind } from "@/shared/src/narration/index.ts";
import { createSpeechEngine } from "@/shared/src/node/narration/engine.ts";
import type { OpenSocket, SpeechSocket } from "@/shared/src/node/narration/speech-socket.ts";
import { spreadWords } from "@/shared/src/node/narration/spoken-wav.ts";
import { serverVoiceSchema } from "@/shared/src/node/narration/voice-lists/server-voice.ts";

import { createClaudeClient } from "./client.ts";
import { createSessionStore } from "./session-store.ts";
import type { SessionStore } from "./session-store.ts";
import { chooseOrganization } from "./session.ts";
import { parseClaudeVoices } from "./voice-list.ts";

// A packet of silence: Opus's own "empty frame" bytes decode to 20 ms
const SILENT_PACKET = new Uint8Array([0xf8, 0xff, 0xfe]);
const SESSION = {
  cookie: "a=b",
  userAgent: "test"
};

const AIRY = serverVoiceSchema.parse({
  serverId: "airy",
  shortName: "claude-airy",
  displayName: "Airy",
  locale: "en",
  gender: "Female"
});
const LISTED = { load: () => Promise.resolve([AIRY]) };

/** What claude.ai answers an app that starts, as far as it is read. */
function appStart(setting: unknown) {
  return JSON.stringify({
    account: {
      name: "not read"
    },
    org_growthbook: {
      features: {
        3144359428: setting
      }
    }
  });
}
function languages(...listed: readonly unknown[]) {
  return {
    speech_input: {
      supported_languages: listed
    }
  };
}

function storeWith(session: typeof SESSION | undefined) {
  return {
    load: () => Promise.resolve(session),
    save: () => Promise.resolve(),
    forget: () => Promise.resolve()
  } satisfies SessionStore;
}

function fakeSocket() {
  const sent: string[] = [];
  function open({ handlers }: Parameters<OpenSocket>[0]) {
    queueMicrotask(() => handlers.onOpen());
    return {
      send(text) {
        sent.push(text);

        if (text.includes("close_stream")) {
          for (let packet = 0; packet < 5; packet += 1) {
            handlers.onBinary(SILENT_PACKET);
          }
          handlers.onText(
            JSON.stringify({
              type: "SpeechComplete",
              audio_sent_ms: 100
            })
          );
        }
      },
      close() {}
    } satisfies SpeechSocket;
  }
  return {
    open,
    sent
  };
}

describe("Claude's voices", () => {
  it("lists nothing while signed out, and its own list once signed in", async () => {
    expect(
      (
        await createClaudeClient({
          store: storeWith(undefined),
          voices: LISTED,
          findOrganization: () => Promise.resolve(undefined)
        }).voiceList()
      ).kind
    ).toBe(VoiceListKind.FAILED);
    expect(
      await createClaudeClient({
        store: storeWith(SESSION),
        voices: LISTED
      }).voiceList()
    ).toEqual({
      kind: VoiceListKind.VOICES,
      voices: [AIRY]
    });
  });

  it("reads each voice once from what claude.ai tells its apps, under its language", () => {
    const setting = languages(
      {
        code: "en",
        voices: [
          {
            id: "airy",
            display_name: "Airy",
            gender: "female"
          },
          { id: "no name" }
        ]
      },
      { code: "no voices" },
      {
        code: "he",
        voices: [
          {
            id: "he-a",
            display_name: "Noa"
          },
          {
            id: "airy",
            display_name: "Airy"
          }
        ]
      }
    );
    const voices = [
      AIRY,
      {
        serverId: "he-a",
        shortName: "claude-he-a",
        displayName: "Noa",
        locale: "he"
      }
    ];
    expect(parseClaudeVoices(appStart({ defaultValue: setting }))).toEqual(voices);
    expect(
      parseClaudeVoices(
        appStart({
          rules: [{ id: "none" }, { force: setting }],
          defaultValue: languages()
        })
      )
    ).toEqual(voices);
    expect(parseClaudeVoices(appStart({ defaultValue: languages() }))).toBeUndefined();
    expect(parseClaudeVoices("<html>")).toBeUndefined();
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
    const signedOut = createClaudeClient({
      store: storeWith(undefined),
      voices: LISTED,
      findOrganization: () => Promise.resolve(undefined)
    });
    const signedIn = createClaudeClient({
      store: storeWith(SESSION),
      voices: LISTED,
      findOrganization: () => Promise.resolve("00000000-0000-4000-8000-000000000000")
    });
    const request = {
      text: "Hello",
      voice: AIRY.shortName,
      rate: NORMAL_RATE
    };
    expect(await signedOut.synthesize(request)).toMatchObject({ kind: "failed" });
    expect(
      await signedIn.synthesize({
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
    const { open, sent } = fakeSocket();
    const engine = createSpeechEngine(
      createClaudeClient({
        store: storeWith(SESSION),
        voices: LISTED,
        openSocket: open,
        findOrganization: () => Promise.resolve("00000000-0000-4000-8000-000000000000")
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
    expect(sent[0]).toContain("Hello there");
    expect(sent[1]).toContain("close_stream");
  });
});
