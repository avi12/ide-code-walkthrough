import { describe, expect, it } from "vitest";

import { decodeMp3 } from "./decode-mp3.ts";
import { durationMs, frameCount, sliceFrom } from "./pcm-clip.ts";
import { TONE_MP3_BASE64 } from "./tone-fixture.ts";
import { encodeWav } from "./wav.ts";

const TONE = Uint8Array.from(Buffer.from(TONE_MP3_BASE64, "base64"));
const TONE_MS = 300;
const TOLERANCE_MS = 80;
const HALF = 150;

describe("decodeMp3", () => {
  it("decodes the tone to 16-bit mono PCM of about its length", async () => {
    const clip = await decodeMp3(TONE);
    expect(clip.sampleRate).toBe(24_000);
    expect(clip.channels).toBe(1);
    expect(Math.abs(durationMs(clip) - TONE_MS)).toBeLessThan(TOLERANCE_MS);
    expect(clip.pcm.some(byte => byte !== 0)).toBe(true);
  });

  it("rejects bytes that are no audio", async () => {
    await expect(decodeMp3(new Uint8Array([1, 2, 3, 4]))).rejects.toThrow();
  });
});

describe("sliceFrom", () => {
  it("keeps the audio from a moment on, sharing the bytes", async () => {
    const clip = await decodeMp3(TONE);
    const rest = sliceFrom({
      clip,
      milliseconds: HALF
    });
    expect(frameCount(rest)).toBeLessThan(frameCount(clip));
    expect(durationMs(rest) + HALF).toBeCloseTo(durationMs(clip), 0);
  });

  it("clamps a moment past the end to an empty clip", async () => {
    const clip = await decodeMp3(TONE);
    expect(
      frameCount(
        sliceFrom({
          clip,
          milliseconds: 60_000
        })
      )
    ).toBe(0);
  });
});

describe("encodeWav", () => {
  it("writes a header that names the clip's format and size", async () => {
    const clip = await decodeMp3(TONE);
    const wav = encodeWav(clip);
    const view = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.subarray(0, 4))).toBe("RIFF");
    expect(view.getUint32(24, true)).toBe(24_000);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(40, true)).toBe(clip.pcm.length);
    expect(wav.length).toBe(44 + clip.pcm.length);
  });
});
