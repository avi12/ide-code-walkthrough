import { createHash } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import type { NarrationRequest, SpokenWord } from "@/shared/src/narration/index.ts";
import { ACCOUNT_VOICE, DEFAULT_VOICE, NORMAL_RATE } from "@/shared/src/narration/index.ts";
import { createEdgeClient } from "@/shared/src/node/narration/edge/client.ts";
import { GOOGLE_VOICES } from "@/shared/src/testing/google-voices.ts";

import { secMsGec, TRUSTED_CLIENT_TOKEN } from "./edge/constants.ts";
import { synthesizeChunk } from "./edge/socket.ts";
import { createSpeechEngine } from "./engine.ts";
import type { NarrationEngine } from "./engine.ts";
import { createNarrationService } from "./service.ts";
import type { OpenSocket, SocketHandlers, SpeechSocket } from "./speech-socket.ts";

const NOW = new Date("2026-10-04T12:03:59Z");

function binaryFrame(audio: number[]) {
  const header = new TextEncoder().encode("Path:audio\r\n");
  const bytes = new Uint8Array(2 + header.length + audio.length);
  new DataView(bytes.buffer).setUint16(0, header.length);
  bytes.set(header, 2);
  bytes.set(audio, 2 + header.length);
  return bytes;
}

function metadataFrame(words: readonly SpokenWord[]) {
  const metadata = words.map(entry => ({
    Type: "WordBoundary",
    Data: {
      Offset: entry.offsetTicks,
      Duration: entry.durationTicks,
      text: {
        Text: entry.text
      }
    }
  }));
  return `Path:audio.metadata\r\n\r\n${JSON.stringify({ Metadata: metadata })}`;
}

interface FakeSocket {
  readonly sent: string[];
  readonly urls: string[];
  readonly open: OpenSocket;
}

/** A socket that answers the way the service does, a tick after it opens. */
function fakeSocket(script: (handlers: SocketHandlers) => void) {
  const sent: string[] = [];
  const urls: string[] = [];
  function open({ url, handlers }: Parameters<OpenSocket>[0]) {
    urls.push(url);
    setTimeout(() => {
      handlers.onOpen();
      script(handlers);
    }, 0);
    return {
      send: text => sent.push(text),
      close: () => undefined
    } satisfies SpeechSocket;
  }
  return {
    sent,
    urls,
    open
  } satisfies FakeSocket;
}

const request: NarrationRequest = {
  text: "Hello world.",
  voice: DEFAULT_VOICE,
  rate: NORMAL_RATE
};

describe("secMsGec", () => {
  it("hashes Windows file time rounded down to 5 minutes", () => {
    const rounded = Date.parse("2026-10-04T12:00:00Z") / 1000 + 11_644_473_600;
    const expected = createHash("sha256")
      .update(`${BigInt(rounded) * 10_000_000n}${TRUSTED_CLIENT_TOKEN}`)
      .digest("hex")
      .toUpperCase();
    expect(secMsGec(NOW.getTime())).toBe(expected);
    expect(secMsGec(NOW.getTime() - 3 * 60_000)).toBe(expected);
    expect(secMsGec(NOW.getTime() + 61_000)).not.toBe(expected);
  });
});

describe("synthesizeChunk", () => {
  it("sends config then SSML and collects audio and words until turn.end", async () => {
    const socket = fakeSocket(handlers => {
      handlers.onBinary(binaryFrame([1, 2]));
      handlers.onText(
        metadataFrame([
          {
            offsetTicks: 10,
            durationTicks: 20,
            text: "Hello"
          }
        ])
      );
      handlers.onBinary(binaryFrame([3]));
      handlers.onText("Path:turn.end\r\n\r\n{}");
    });
    const outcome = await synthesizeChunk({
      ...request,
      text: "Hello",
      openSocket: socket.open,
      now: () => NOW
    });
    expect(outcome).toEqual({
      kind: "spoken",
      audio: new Uint8Array([1, 2, 3]),
      words: [
        {
          offsetTicks: 10,
          durationTicks: 20,
          text: "Hello"
        }
      ]
    });
    expect(socket.sent).toHaveLength(2);
    expect(socket.sent[0]).toContain("Path:speech.config");
    expect(socket.sent[1]).toContain("<speak");
    expect(socket.urls[0]).toContain("Sec-MS-GEC=");
  });

  it("reports a connection that drops early", async () => {
    const socket = fakeSocket(handlers => handlers.onClose(1006));
    const outcome = await synthesizeChunk({
      ...request,
      openSocket: socket.open
    });
    expect(outcome).toEqual({
      kind: "failed",
      reason: "Connection dropped before the audio finished (1006)"
    });
  });

  it("asks again after a connection drops, and speaks", async () => {
    let calls = 0;
    const socket = fakeSocket(handlers => {
      calls += 1;

      if (calls === 1) {
        handlers.onClose(1006);
        return;
      }

      handlers.onText("Path:turn.end\r\n\r\n");
    });
    const outcome = await synthesizeChunk({
      ...request,
      openSocket: socket.open
    });
    expect(outcome.kind).toBe("spoken");
    expect(socket.urls).toHaveLength(2);
  });

  it("reports a refused connection", async () => {
    const socket = fakeSocket(handlers => handlers.onError());
    expect(
      await synthesizeChunk({
        ...request,
        openSocket: socket.open
      })
    ).toEqual({
      kind: "failed",
      reason: "The Read Aloud service refused the connection"
    });
  });

  it("reports a voice the service will not speak in, without asking again", async () => {
    const socket = fakeSocket(handlers => handlers.onClose(1007));
    const outcome = await synthesizeChunk({
      ...request,
      openSocket: socket.open
    });
    expect(outcome.kind).toBe("refused");
    expect(socket.urls).toHaveLength(1);
  });

  it("stops when aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const socket = fakeSocket(() => undefined);
    const outcome = await synthesizeChunk({
      ...request,
      openSocket: socket.open,
      signal: controller.signal
    });
    expect(outcome.kind).toBe("failed");
    expect(socket.urls).toHaveLength(0);
  });

  it("leaves no timer behind when the socket cannot be made", async () => {
    vi.useFakeTimers();

    try {
      const failing = synthesizeChunk({
        ...request,
        openSocket() {
          throw new TypeError("bad header");
        }
      });
      await expect(failing).rejects.toThrow("bad header");
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Edge's engine", () => {
  function speakingSocket() {
    return fakeSocket(handlers => {
      handlers.onBinary(binaryFrame([9, 9]));
      handlers.onText(
        metadataFrame([
          {
            offsetTicks: 0,
            durationTicks: 10_000,
            text: "Hello"
          }
        ])
      );
      handlers.onText("Path:turn.end\r\n\r\n{}");
    });
  }

  it("turns the request into a clip with word timings in the original text", async () => {
    const socket = speakingSocket();
    const engine = createSpeechEngine(
      createEdgeClient({
        openSocket: socket.open,
        voices: {
          load: () => Promise.reject(new Error("no voice list for Latin text"))
        }
      })
    );
    const outcome = await engine.speak({
      request: {
        ...request,
        text: "Hello"
      }
    });
    expect(outcome.kind).toBe("spoken");

    if (outcome.kind === "spoken") {
      expect(outcome.clip.words).toEqual([
        {
          offsetMilliseconds: 0,
          durationMilliseconds: 1,
          text: "Hello",
          textOffset: 0
        }
      ]);
      expect([...outcome.clip.audio]).toEqual([9, 9]);
    }
  });

  it("refuses blank text and silent replies", async () => {
    const engine = createSpeechEngine(
      createEdgeClient({
        openSocket: fakeSocket(handlers => handlers.onText("Path:turn.end\r\n\r\n{}")).open
      })
    );
    expect(
      (
        await engine.speak({
          request: {
            ...request,
            text: "  "
          }
        })
      ).kind
    ).toBe("failed");
    expect((await engine.speak({ request })).kind).toBe("failed");
  });
});

describe("createNarrationService", () => {
  const clip = {
    mimeType: "audio/mpeg",
    audio: new Uint8Array([1]),
    words: []
  } as const;

  /** An engine nobody may ask: a text must never reach the company whose voice was not picked. */
  const untouched: NarrationEngine = {
    speak: () => Promise.reject(new Error("the other company was asked to speak")),
    voiceList: () => Promise.reject(new Error("offline"))
  };

  it("sends a text to the company of its voice and to no other", async () => {
    const asked: string[] = [];
    const speaking: NarrationEngine = {
      speak({ request: { voice } }) {
        asked.push(voice);
        return Promise.resolve({
          kind: "spoken",
          clip
        });
      },
      voiceList: untouched.voiceList
    };
    const google = createNarrationService({
      microsoft: untouched,
      google: speaking,
      claude: untouched,
      chatgpt: untouched
    });
    const microsoft = createNarrationService({
      microsoft: speaking,
      google: untouched,
      claude: untouched,
      chatgpt: untouched
    });
    const [orbit] = GOOGLE_VOICES.filter(voice => voice.shortName === "google-Orbit");
    expect(
      await google.narrate({
        ...request,
        voice: orbit?.shortName ?? DEFAULT_VOICE
      })
    ).toMatchObject({ kind: "spoken" });
    expect(await microsoft.narrate(request)).toMatchObject({ kind: "spoken" });
    expect(asked).toEqual(["google-Orbit", DEFAULT_VOICE]);
  });

  it("does not try the other company after a failure", async () => {
    const service = createNarrationService({
      microsoft: untouched,
      claude: untouched,
      chatgpt: untouched,
      google: {
        speak: () =>
          Promise.resolve({
            kind: "failed",
            reason: "silent"
          }),
        voiceList: untouched.voiceList
      }
    });
    const [voice] = GOOGLE_VOICES;
    expect(
      await service.narrate({
        ...request,
        voice: voice?.shortName ?? DEFAULT_VOICE
      })
    ).toEqual({
      kind: "failed",
      reason: "silent"
    });
  });

  it("lists one company's voices when the other's cannot be had", async () => {
    const service = createNarrationService({
      microsoft: untouched,
      claude: untouched,
      chatgpt: untouched,
      google: {
        ...untouched,
        voiceList: () =>
          Promise.resolve({
            kind: "voices",
            voices: GOOGLE_VOICES
          })
      }
    });
    expect(await service.voices()).toEqual({
      voices: GOOGLE_VOICES,
      unavailable: ["microsoft", "claude", "chatgpt"]
    });
  });

  it("shares one synthesis between identical requests and retries after a failure", async () => {
    let calls = 0;
    const engine: NarrationEngine = {
      speak() {
        calls += 1;
        return Promise.resolve(
          calls === 1
            ? {
                kind: "failed",
                reason: "boom"
              }
            : {
                kind: "spoken",
                clip,
                voice: DEFAULT_VOICE
              }
        );
      },
      voiceList: () =>
        Promise.resolve({
          kind: "failed",
          reason: "none"
        })
    };
    const service = createNarrationService({
      microsoft: engine,
      google: untouched,
      claude: untouched,
      chatgpt: untouched
    });
    expect(await service.narrate(request)).toEqual({
      kind: "failed",
      reason: "boom"
    });
    await Promise.resolve();
    const [first, second] = await Promise.all([service.narrate(request), service.narrate(request)]);
    expect(first.kind).toBe("spoken");
    expect(second).toBe(first);
    expect(calls).toBe(2);
    expect(await service.voices()).toEqual({
      voices: [],
      unavailable: ["microsoft", "google", "claude", "chatgpt"]
    });
  });

  it("speaks again for a company whose account changed, and only for it", async () => {
    const asked: string[] = [];
    const speaking: NarrationEngine = {
      ...untouched,
      speak({ request: { voice } }) {
        asked.push(voice);
        return Promise.resolve({
          kind: "spoken",
          clip
        });
      }
    };
    const service = createNarrationService({
      microsoft: speaking,
      google: untouched,
      claude: untouched,
      chatgpt: speaking
    });
    const account = {
      ...request,
      voice: ACCOUNT_VOICE
    };
    await service.narrate(request);
    await service.narrate(account);
    service.forgetClips("chatgpt");
    await service.narrate(request);
    await service.narrate(account);
    expect(asked).toEqual([DEFAULT_VOICE, ACCOUNT_VOICE, ACCOUNT_VOICE]);
  });

  it("turns a thrown error into a failure value", async () => {
    const engine: NarrationEngine = {
      ...untouched,
      speak: () => Promise.reject(new Error("offline"))
    };
    const service = createNarrationService({
      microsoft: engine,
      google: untouched,
      claude: untouched,
      chatgpt: untouched
    });
    expect(await service.narrate(request)).toEqual({
      kind: "failed",
      reason: "offline"
    });
  });
});
