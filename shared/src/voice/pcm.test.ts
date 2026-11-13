import { describe, expect, it } from "vitest";

import { BYTES_PER_SAMPLE, downsample, floatToPcm16, level, pcm16Bytes, pcm16ToFloat, toMicFormat } from "./pcm.ts";

describe("pcm", () => {
  it("maps the full float range onto 16-bit samples and clamps the rest", () => {
    expect([...floatToPcm16(Float32Array.of(0, 1, -1, 2, -2))]).toEqual([0, 32767, -32768, 32767, -32768]);
  });

  it("reads little-endian samples back into floats", () => {
    const bytes = pcm16Bytes(Int16Array.of(0, 32767, -32768));
    expect([...bytes]).toEqual([0, 0, 255, 0x7f, 0, 128]);
    expect([...pcm16ToFloat(bytes)]).toEqual([0, 1, -1]);
  });

  it("ignores a trailing odd byte", () => {
    expect(pcm16ToFloat(Uint8Array.of(0, 0, 1))).toHaveLength(1);
  });

  it("averages each window down to the target rate", () => {
    const samples = Float32Array.of(0, 1, 0.5, -1, -0.5, 0);
    expect([
      ...downsample({
        samples,
        fromRate: 48_000,
        toRate: 16_000
      })
    ]).toEqual([0.5, -0.5]);
  });

  it("leaves audio that is already at the target rate untouched", () => {
    const samples = Float32Array.of(0.25, 0.5);
    expect(
      downsample({
        samples,
        fromRate: 16_000,
        toRate: 16_000
      })
    ).toBe(samples);
  });

  it("turns 48 kHz capture into a third as many 16 kHz samples", () => {
    const capture = pcm16Bytes(new Int16Array(480).fill(1000));
    const mic = toMicFormat({
      bytes: capture,
      fromRate: 48_000
    });
    expect(mic).toHaveLength(160 * BYTES_PER_SAMPLE);
    expect(pcm16ToFloat(mic).every(sample => sample === Math.fround(1000 / 32767))).toBe(true);
    expect(
      toMicFormat({
        bytes: capture,
        fromRate: 16_000
      })
    ).toBe(capture);
  });

  it("measures the level as root mean square", () => {
    expect(level(new Uint8Array(0))).toBe(0);
    expect(level(new Uint8Array(8))).toBe(0);
    expect(level(pcm16Bytes(Int16Array.of(32767, -32768)))).toBeCloseTo(1, 6);
  });
});
