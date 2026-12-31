import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TONE_MP3_BASE64 } from "@/shared/src/audio/tone-fixture.ts";
import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";
import { NORMAL_RATE } from "@/shared/src/narration/index.ts";
import type { RatePercent } from "@/shared/src/narration/index.ts";
import { createSpeechEngine } from "@/shared/src/node/narration/engine.ts";
import { GOOGLE_VOICES } from "@/shared/src/testing/google-voices.ts";

import { createApiKeySource } from "./api-key.ts";
import type { OpenChannel } from "./channel.ts";
import { createGoogleClient as createClient } from "./client.ts";
import type { FetchPage } from "./gemini-page.ts";
import { decodeMessage, encodeMessage } from "./protobuf.ts";
import type { Bytes, EncodedField } from "./protobuf.ts";
import { SILENCE_TIMEOUT_MILLISECONDS } from "./speech.ts";

const TTS_REQUEST = 27_801_516;
const TTS_RESPONSE = 28_599_812;
const WORD_START = 1;
const WORD_END = 2;
const orbit = brand<VoiceName>("google-Orbit");
const audio = new Uint8Array([1, 2, 3]);

function speech(fields: readonly EncodedField[]) {
  return encodeMessage([[TTS_RESPONSE, encodeMessage(fields)]]);
}
function sound(bytes: Bytes = audio) {
  return speech([[1, bytes]]);
}
const endOfData = speech([[2, true]]);

/** The wire's times are 64-bit floats, which only the server ever sends. */
function mark({ kind, character, seconds }: { kind: number; character: number; seconds: number }) {
  const secondsTag = 33;
  const position = encodeMessage([[3, character]]);
  const head = encodeMessage([
    [2, position],
    [3, kind]
  ]);
  return speech([[5, Uint8Array.from([...head, secondsTag, ...new Uint8Array(new Float64Array([seconds]).buffer)])]]);
}
function word({ from, to, at }: { from: number; to: number; at: number }) {
  return [
    mark({
      kind: WORD_START,
      character: from,
      seconds: at
    }),
    mark({
      kind: WORD_END,
      character: to,
      seconds: at + 0.25
    })
  ];
}

/** The channel's body, cut in the middle of a chunk the way the network does. */
function bodyOf(messages: readonly Bytes[]) {
  const chunks = messages.map((message, i) => {
    const json = `${JSON.stringify([[i + 1, [Buffer.from(message).toString("base64")]]])}\n`;
    return `${json.length}\n${json}`;
  });
  const bytes = new TextEncoder().encode(`14\n[[1,["noop"]]]${chunks.join("")}`);
  const middle = Math.floor(bytes.length / 2);
  return new ReadableStream<Bytes>({
    start(controller) {
      controller.enqueue(bytes.slice(0, middle));
      controller.enqueue(bytes.slice(middle));
      controller.close();
    }
  });
}
function answering(messages: readonly Bytes[]) {
  return (() => Promise.resolve(new Response(bodyOf(messages)))) satisfies OpenChannel;
}

/** Holds the connection open and says nothing, as the server does with a key it does not take. */
function silence({ signal }: Parameters<OpenChannel>[0]) {
  return new Promise<Response>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason));
  });
}

/** The text a request asks to be spoken, and the voice. */
function askedIn(url: string) {
  const messages = new URLSearchParams(new URL(url).searchParams.get("$req") ?? "");
  const sent = decodeMessage(Uint8Array.from(Buffer.from(messages.get("req1___data__") ?? "", "base64")));
  const request = decodeMessage(sent.bytes(TTS_REQUEST));
  const decoder = new TextDecoder();
  return {
    text: decoder.decode(request.bytes(1)),
    voice: decoder.decode(request.bytes(4))
  };
}

function pageWith(key: string) {
  return `window.WIZ_global_data = {"SNlM0e":"x","VVlN6d":"${key}"};`;
}
function fetchPage() {
  return Promise.resolve(pageWith("made-up-key"));
}
function speak({ text, openChannel, voice = orbit }: { text: string; openChannel: OpenChannel; voice?: VoiceName }) {
  return createGoogleClient({
    openChannel,
    fetchPage
  }).synthesize({
    text,
    voice
  });
}

/** Keys that are kept in memory alone, since the real place is the listener's own. */
function keysFrom(page: FetchPage) {
  let key: unknown;
  return createApiKeySource({
    fetchPage: page,
    kept: {
      load: () => Promise.resolve(key),
      save(found) {
        key = found;
        return Promise.resolve();
      }
    }
  });
}

/** The client of a listener who has Google's list. */
function createGoogleClient({
  fetchPage: page,
  ...options
}: Omit<NonNullable<Parameters<typeof createClient>[0]>, "keys"> & { fetchPage: FetchPage }) {
  return createClient({
    keys: keysFrom(page),
    voices: {
      load: () => Promise.resolve(GOOGLE_VOICES)
    },
    ...options
  });
}

describe("protobuf", () => {
  it("reads back what it writes, and what is missing as nothing", () => {
    const message = decodeMessage(
      encodeMessage([
        [TTS_REQUEST, "שלום"],
        [2, 300]
      ])
    );
    expect(new TextDecoder().decode(message.bytes(TTS_REQUEST))).toBe("שלום");
    expect(message.number(2)).toBe(300);
    expect(message.number(3)).toBeUndefined();
    expect(decodeMessage().bytes(1)).toBeUndefined();
  });

  it("refuses a message that ends in the middle of a field", () => {
    const whole = encodeMessage([[1, "Hello"]]);
    expect(() => decodeMessage(whole.slice(0, 4))).toThrow(RangeError);
  });
});

describe("Google's client", () => {
  it("collects the audio and times each word, counting an emoji as one character", async () => {
    const outcome = await speak({
      text: "😀 there you",
      openChannel: answering([
        sound(),
        ...word({
          from: 2,
          to: 7,
          at: 0.25
        }),
        sound(),
        ...word({
          from: 8,
          to: 11,
          at: 0.75
        }),
        endOfData
      ])
    });
    expect(outcome).toEqual({
      kind: "spoken",
      audio: new Uint8Array([1, 2, 3, 1, 2, 3]),
      words: [
        {
          offsetTicks: 2_500_000,
          durationTicks: 2_500_000,
          text: "there",
          chunkOffset: 3
        },
        {
          offsetTicks: 7_500_000,
          durationTicks: 2_500_000,
          text: "you",
          chunkOffset: 9
        }
      ]
    });
  });

  it("finds a bracketed word, of which the service marks only the brackets", async () => {
    const outcome = await speak({
      text: "Say (Hello) now",
      openChannel: answering([
        sound(),
        ...word({
          from: 0,
          to: 3,
          at: 0
        }),
        ...word({
          from: 4,
          to: 5,
          at: 0.5
        }),
        ...word({
          from: 10,
          to: 11,
          at: 1
        }),
        ...word({
          from: 12,
          to: 15,
          at: 1.5
        }),
        endOfData
      ])
    });
    expect(outcome.kind === "spoken" && outcome.words.map(({ text, chunkOffset }) => [text, chunkOffset])).toEqual([
      ["Say", 0],
      ["Hello", 5],
      ["now", 12]
    ]);
  });

  it("asks for the voice by the server's own name, with the page's key", async () => {
    const urls: string[] = [];
    await speak({
      text: "Hello",
      voice: brand<VoiceName>("google-Polaris"),
      openChannel(request) {
        urls.push(request.url);
        return answering([sound(), endOfData])();
      }
    });
    const [url = ""] = urls;
    expect(new URL(url).searchParams.get("$httpHeaders")).toContain("X-Goog-Api-Key:made-up-key\r\n");
    expect(askedIn(url)).toEqual({
      text: "Hello",
      voice: "E22"
    });
  });

  it("sends no backtick, behind which the service miscounts, and keeps every place", async () => {
    let sent = "";
    const outcome = await speak({
      text: "Use `npm run` now",
      openChannel(request) {
        sent = askedIn(request.url).text;
        return answering([
          sound(),
          ...word({
            from: 5,
            to: 8,
            at: 0.5
          }),
          endOfData
        ])();
      }
    });
    expect(sent).toBe("Use  npm run  now");
    expect(outcome).toMatchObject({
      words: [
        {
          text: "npm",
          chunkOffset: 5
        }
      ]
    });
  });

  it("sends no quotes, which make the service lose words, but keeps the one inside a Hebrew acronym", async () => {
    let sent = "";
    await speak({
      text: '“Hello” she said, צה"ל',
      openChannel(request) {
        sent = askedIn(request.url).text;
        return answering([sound(), endOfData])();
      }
    });
    expect(sent).toBe(' Hello  she said, צה"ל');
  });

  it("lists and speaks for a listener who is signed in no more, from the list Google gave", async () => {
    const client = createGoogleClient({
      isSignedIn: () => Promise.resolve(false),
      openChannel: answering([sound(), endOfData]),
      fetchPage
    });
    expect(await client.voiceList()).toEqual({
      voices: GOOGLE_VOICES,
      isSignedIn: false
    });
    expect(
      await client.synthesize({
        text: "Hello",
        voice: orbit
      })
    ).toMatchObject({ kind: "spoken" });
  });

  it("has no voice until Google gave its list, and says what brings it", async () => {
    const client = createClient({
      voices: {
        load: () => Promise.resolve(undefined)
      },
      openChannel: () => Promise.reject(new Error("asked without a voice")),
      keys: keysFrom(fetchPage)
    });
    expect(await client.voiceList()).toBeUndefined();
    expect(
      await client.synthesize({
        text: "Hello",
        voice: orbit
      })
    ).toEqual({
      kind: "failed",
      reason: "Sign in to Google to use its voices"
    });
  });

  it("reports a text the server turns down", async () => {
    const turnedDown = encodeMessage([[1, 2]]);
    expect(
      await speak({
        text: "Hello",
        openChannel: answering([turnedDown])
      })
    ).toMatchObject({
      kind: "failed",
      reason: expect.stringContaining("couldn't read")
    });
  });

  it("does not ask again after a refusal that would only repeat", async () => {
    let requests = 0;
    const outcome = await speak({
      text: "Hello",
      openChannel() {
        requests += 1;
        return Promise.resolve(new Response("no", { status: 400 }));
      }
    });
    expect(outcome).toMatchObject({
      kind: "failed",
      reason: expect.stringContaining("400")
    });
    expect(requests).toBe(1);
  });
});

describe("Google's client and time", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("asks again when the connection drops before the end", async () => {
    let requests = 0;
    const speaking = speak({
      text: "Hello",
      openChannel() {
        requests += 1;
        return answering(requests === 1 ? [sound()] : [sound(), endOfData])();
      }
    });
    await vi.runAllTimersAsync();
    expect(await speaking).toMatchObject({
      kind: "spoken",
      audio
    });
    expect(requests).toBe(2);
  });

  it("gives up on a server that never answers, after one look for a new key", async () => {
    let pages = 0;
    let requests = 0;
    const speaking = createGoogleClient({
      openChannel(request) {
        requests += 1;
        return silence(request);
      },
      fetchPage() {
        pages += 1;
        return fetchPage();
      }
    }).synthesize({
      text: "Hello",
      voice: orbit
    });
    await vi.advanceTimersByTimeAsync(SILENCE_TIMEOUT_MILLISECONDS);
    expect(await speaking).toMatchObject({
      kind: "failed",
      reason: expect.stringContaining("didn't answer")
    });
    expect([requests, pages]).toEqual([1, 2]);
  });

  it("carries on with the key Google changed to", async () => {
    const pages = ["old-key", "new-key"];
    const speaking = createGoogleClient({
      openChannel: request => (request.url.includes("new-key") ? answering([sound(), endOfData])() : silence(request)),
      fetchPage: () => Promise.resolve(pageWith(pages.shift() ?? "none-left"))
    }).synthesize({
      text: "Hello",
      voice: orbit
    });
    await vi.advanceTimersByTimeAsync(SILENCE_TIMEOUT_MILLISECONDS);
    expect(await speaking).toMatchObject({ kind: "spoken" });
    expect(pages).toEqual([]);
  });

  it("says so when the page carries no key, and looks again the next time", async () => {
    const pages = [undefined, "<html>", pageWith("made-up-key")];
    const client = createGoogleClient({
      openChannel: answering([sound(), endOfData]),
      fetchPage: () => Promise.resolve(pages.shift())
    });
    const request = {
      text: "Hello",
      voice: orbit
    };
    expect((await client.synthesize(request)).kind).toBe("failed");
    expect((await client.synthesize(request)).kind).toBe("failed");
    expect((await client.synthesize(request)).kind).toBe("spoken");
  });
});

describe("Google's engine", () => {
  const tone = Uint8Array.from(Buffer.from(TONE_MP3_BASE64, "base64"));
  const engine = createSpeechEngine(
    createGoogleClient({
      openChannel: answering([
        sound(tone),
        ...word({
          from: 0,
          to: 5,
          at: 0.1
        }),
        endOfData
      ]),
      fetchPage
    })
  );
  function speakAt(rate: RatePercent) {
    return engine.speak({
      text: "Hello",
      voice: orbit,
      rate
    });
  }

  it("leaves the service's own mp3 alone at normal speed", async () => {
    expect(await speakAt(NORMAL_RATE)).toMatchObject({
      kind: "spoken",
      clip: {
        mimeType: "audio/mpeg",
        audio: tone,
        words: [{ offsetMilliseconds: 100 }]
      }
    });
  });

  it("brings the audio and the words to the asked speed", async () => {
    const outcome = await speakAt(brand<RatePercent>(100));
    expect(outcome).toMatchObject({
      kind: "spoken",
      clip: {
        mimeType: "audio/wav",
        words: [
          {
            offsetMilliseconds: 50,
            durationMilliseconds: 125,
            text: "Hello",
            textOffset: 0
          }
        ]
      }
    });
  });

  it("cuts a long text to what one request may carry and joins it in order", async () => {
    const lengths: number[] = [];
    const long = createSpeechEngine(
      createGoogleClient({
        openChannel(request) {
          const { text } = askedIn(request.url);
          lengths.push(text.length);
          const from = text.length - text.trimStart().length;
          return answering([
            sound(new Uint8Array(8000)),
            ...word({
              from,
              to: from + 3,
              at: 0
            }),
            endOfData
          ])();
        },
        fetchPage
      })
    );
    const text = "One sentence that says something. ".repeat(40).trim();
    const outcome = await long.speak({
      text,
      voice: orbit,
      rate: NORMAL_RATE
    });
    expect(Math.max(...lengths)).toBeLessThanOrEqual(500);
    expect(lengths.reduce((total, length) => total + length, 0)).toBe(text.length);
    // 8000 bytes of 64 kbit/s mp3 is one second
    expect(outcome.kind === "spoken" && outcome.clip.words.map(entry => entry.offsetMilliseconds)).toEqual([
      0, 1000, 2000
    ]);
    expect(
      outcome.kind === "spoken" && outcome.clip.words.map(entry => text.slice(entry.textOffset).slice(0, 3))
    ).toEqual(["One", "One", "One"]);
  });
});
