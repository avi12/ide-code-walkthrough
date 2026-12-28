import { describe, expect, it } from "vitest";

import { decodeAudio } from "./decode-audio.ts";
import { decodeMp3 } from "./decode-mp3.ts";
import { durationMs, frameCount, sliceFrom } from "./pcm-clip.ts";
import type { PcmClip } from "./pcm-clip.ts";
import { stretchTime } from "./time-stretch.ts";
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

describe("decodeAudio", () => {
  it("reads both formats a narration comes in", async () => {
    const clip = await decodeMp3(TONE);
    expect(await decodeAudio(TONE)).toEqual(clip);
    expect(await decodeAudio(encodeWav(clip))).toEqual(clip);
  });

  it("refuses a WAV file cut short", async () => {
    const wav = encodeWav(await decodeMp3(TONE));
    await expect(decodeAudio(wav.slice(0, 20))).rejects.toThrow("WAV");
  });
});

const SAMPLE_RATE = 24_000;
const PITCH = 200;
const LOUDNESS = 10_000;

describe("stretchTime", () => {
  /** One second of a steady 200 Hz tone. */
  function tone() {
    const samples = Int16Array.from({ length: SAMPLE_RATE }, (_, i) =>
      Math.round(LOUDNESS * Math.sin((2 * Math.PI * PITCH * i) / SAMPLE_RATE))
    );
    return {
      pcm: new Uint8Array(samples.buffer),
      sampleRate: SAMPLE_RATE,
      channels: 1
    } satisfies PcmClip;
  }

  function samplesOf(clip: PcmClip) {
    return new Int16Array(clip.pcm.slice().buffer);
  }

  /** How often a second the sound starts a new wave. */
  function pitchOf(clip: PcmClip) {
    const samples = samplesOf(clip);
    const waves = samples.filter((sample, i) => sample >= 0 && (samples[i - 1] ?? 0) < 0).length;
    return waves / (samples.length / clip.sampleRate);
  }

  it.each([0.5, 0.9, 1.5, 2])("plays %s times as fast at the same pitch and loudness", speed => {
    const stretched = stretchTime({
      clip: tone(),
      speed
    });
    expect(durationMs(stretched)).toBeCloseTo(1000 / speed, 0);
    expect(Math.abs(pitchOf(stretched) - PITCH)).toBeLessThan(5);
    expect(Math.abs(Math.max(...samplesOf(stretched)) - LOUDNESS)).toBeLessThan(LOUDNESS / 20);
  });

  it("keeps an empty clip empty", () => {
    expect(
      stretchTime({
        clip: {
          ...tone(),
          pcm: new Uint8Array()
        },
        speed: 2
      }).pcm
    ).toHaveLength(0);
  });
});
