import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { VoiceName } from "@/shared/src/model.ts";

import { assembleClip } from "./speech/assemble.ts";
import {
  configMessage,
  FramePath,
  MP3_OUTPUT_FORMAT,
  parseBinaryFrame,
  parseTextFrame,
  parseWordMetadata,
  ssmlMessage
} from "./speech/frames.ts";
import { RATE_NORMAL, toRatePercent, toVoiceName } from "./speech/types.ts";
import type { RatePercent } from "./speech/types.ts";
import { createWordLocator, splitIntoChunks } from "./text/chunks.ts";
import { buildSsml, sanitizeText, unescapeXml } from "./text/ssml.ts";

const aria = brand<VoiceName>("en-US-AriaNeural");
function rate(value: number) {
  return brand<RatePercent>(value);
}

describe("rate and voice brands", () => {
  it("accepts -50..100 and refuses the rest", () => {
    expect(toRatePercent(-50).ok).toBe(true);
    expect(toRatePercent(100).ok).toBe(true);
    expect(toRatePercent(101).ok).toBe(false);
    expect(toRatePercent(-51).ok).toBe(false);
    expect(toRatePercent(1.5).ok).toBe(false);
    expect(toVoiceName(" ").ok).toBe(false);
  });
});

describe("ssml", () => {
  it("escapes XML and straightens quotes", () => {
    const ssml = buildSsml({
      text: "Tom & “Jerry” <3",
      voice: aria,
      rate: RATE_NORMAL
    });
    expect(ssml).toContain("Tom &amp; &quot;Jerry&quot; &lt;3");
    expect(ssml).toContain("xml:lang='en-US'");
    expect(ssml).toContain("rate='+0%'");
  });

  it("writes the rate as a signed percentage", () => {
    const voice = brand<VoiceName>("de-DE-KatjaNeural");
    expect(
      buildSsml({
        text: "x",
        voice,
        rate: rate(-30)
      })
    ).toContain("rate='-30%'");
    expect(
      buildSsml({
        text: "x",
        voice,
        rate: rate(20)
      })
    ).toContain("rate='+20%'");
  });

  it("sanitize keeps the length and drops control characters", () => {
    const text = "a\u0001b’c\td";
    expect(sanitizeText(text)).toBe("a b'c\td");
    expect(sanitizeText(text)).toHaveLength(text.length);
  });

  it("unescapes words the SSML escaped", () => {
    expect(unescapeXml("&lt;b&gt; &amp; &quot;it&apos;s&quot;")).toBe('<b> & "it\'s"');
  });
});

describe("frames", () => {
  it("parses text frames", () => {
    const frame = parseTextFrame("X-RequestId:abc\r\nPath:turn.end\r\n\r\n{}");
    expect(frame.path).toBe(FramePath.TURN_END);
    expect(frame.body).toBe("{}");
    expect(frame.headers["X-RequestId"]).toBe("abc");
  });

  it("builds the frames Edge sends", () => {
    const config = parseTextFrame(configMessage({ timestamp: "t" }));
    expect(config.path).toBe(FramePath.SPEECH_CONFIG);
    expect(config.body).toContain(MP3_OUTPUT_FORMAT);
    expect(config.body).toContain('"wordBoundaryEnabled":"true"');
    const ssml = parseTextFrame(
      ssmlMessage({
        requestId: "id",
        ssml: "<speak/>",
        timestamp: "t"
      })
    );
    expect(ssml.path).toBe(FramePath.SSML);
    expect(ssml.body).toBe("<speak/>");
  });

  it("parses binary frames", () => {
    const header = new TextEncoder().encode("Path:audio\r\n");
    const bytes = new Uint8Array(2 + header.length + 3);
    new DataView(bytes.buffer).setUint16(0, header.length);
    bytes.set(header, 2);
    bytes.set([7, 8, 9], 2 + header.length);
    const frame = parseBinaryFrame(bytes);
    expect(frame?.path).toBe(FramePath.AUDIO);
    expect([...(frame?.audio ?? [])]).toEqual([7, 8, 9]);
    expect(parseBinaryFrame(new Uint8Array([0, 50, 1]))).toBeUndefined();
  });

  it("extracts word boundaries in ticks", () => {
    const body =
      '{"Metadata":[{"Type":"WordBoundary","Data":{"Offset":1000000,"Duration":5000000,' +
      '"text":{"Text":"Hi &amp; bye"}}},{"Type":"SessionEnd","Data":{}}]}';
    const result = parseWordMetadata(body);
    expect(result).toEqual({
      ok: true,
      value: [
        {
          offsetTicks: 1_000_000,
          durationTicks: 5_000_000,
          text: "Hi & bye"
        }
      ]
    });
  });

  it("reports malformed metadata as a value", () => {
    expect(parseWordMetadata("not json").ok).toBe(false);
    expect(parseWordMetadata("[]").ok).toBe(false);
  });
});

describe("chunks", () => {
  it("keeps short text whole", () => {
    expect(
      splitIntoChunks({
        text: "Hello there.",
        maxLength: 20
      })
    ).toEqual([
      {
        text: "Hello there.",
        start: 0
      }
    ]);
  });

  it("splits at sentence ends and keeps offsets", () => {
    const text = "One two three. Four five six. Seven eight nine.";
    const chunks = splitIntoChunks({
      text,
      maxLength: 20
    });
    expect(chunks.map(chunk => chunk.text).join("")).toBe(text);
    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(20);
      expect(text.slice(chunk.start, chunk.start + chunk.text.length)).toBe(chunk.text);
    }
  });

  it("splits after a Chinese sentence, which no space follows", () => {
    expect(
      splitIntoChunks({
        text: "这是第一句话。这是第二句话。",
        maxLength: 10
      }).map(chunk => chunk.text)
    ).toEqual(["这是第一句话。", "这是第二句话。"]);
  });

  it("hard-cuts text without spaces", () => {
    expect(
      splitIntoChunks({
        text: "a".repeat(25),
        maxLength: 10
      }).map(chunk => chunk.text.length)
    ).toEqual([10, 10, 5]);
  });

  it("locates each word after the previous one", () => {
    const locate = createWordLocator({ text: "the cat and the dog" });
    expect(locate("the")).toBe(0);
    expect(locate("the")).toBe(12);
    expect(locate("cat")).toBeUndefined();
  });
});

describe("assembleClip", () => {
  it("puts chunks onto one timeline and into the original text", () => {
    const text = "Say “hi”. Then go.";
    const chunks = splitIntoChunks({
      text,
      maxLength: 12
    });
    expect(chunks).toHaveLength(2);
    const [firstChunk, secondChunk] = chunks;
    if (firstChunk === undefined || secondChunk === undefined) {
      throw new Error("expected two chunks");
    }

    // 6000 bytes of 48 kbit/s mp3 is one second
    const first = {
      chunk: firstChunk,
      audio: new Uint8Array(6000),
      words: [
        {
          offsetTicks: 0,
          durationTicks: 2_000_000,
          text: "Say"
        },
        {
          offsetTicks: 3_000_000,
          durationTicks: 1,
          text: "hi"
        }
      ]
    };
    const second = {
      chunk: secondChunk,
      audio: new Uint8Array(10),
      words: [
        {
          offsetTicks: 500_000,
          durationTicks: 1,
          text: "Then"
        },
        {
          offsetTicks: 900_000,
          durationTicks: 1,
          text: "go"
        }
      ]
    };
    const clip = assembleClip({
      text,
      chunks: [first, second],
      bitsPerSecond: 48_000
    });
    // The same bytes at 64 kbit/s last three quarters of a second
    expect(
      assembleClip({
        text,
        chunks: [first, second],
        bitsPerSecond: 64_000
      }).words[2]?.offsetMilliseconds
    ).toBe(800);
    expect(clip.audio).toHaveLength(6010);
    expect(clip.mimeType).toBe("audio/mpeg");
    expect(clip.words).toEqual([
      {
        offsetMilliseconds: 0,
        durationMilliseconds: 200,
        text: "Say",
        textOffset: 0
      },
      {
        offsetMilliseconds: 300,
        durationMilliseconds: 0,
        text: "hi",
        textOffset: 5
      },
      {
        offsetMilliseconds: 1050,
        durationMilliseconds: 0,
        text: "Then",
        textOffset: 10
      },
      {
        offsetMilliseconds: 1090,
        durationMilliseconds: 0,
        text: "go",
        textOffset: 15
      }
    ]);
  });
});
