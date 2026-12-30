// A WAV file around a clip: the one container every operating system's own player opens.
import { frameBytes, type PcmClip } from "./pcm-clip.ts";

const HEADER_BYTES = 44;
const FORMAT_CHUNK_BYTES = 16;
const FORMAT_PCM = 1;
const BITS_PER_SAMPLE = 16;

/** Where each field sits in the 44-byte header of a canonical WAV file. */
const OFFSET = {
  RIFF: 0,
  FILE_SIZE: 4,
  WAVE_AND_FORMAT: 8,
  FORMAT_SIZE: 16,
  FORMAT_TAG: 20,
  CHANNELS: 22,
  SAMPLE_RATE: 24,
  BYTE_RATE: 28,
  BLOCK_ALIGN: 32,
  BITS: 34,
  DATA: 36,
  DATA_SIZE: 40
} as const;
const RIFF_PREFIX_BYTES = 8;
const RIFF_TAG = "RIFF";

/** Whether the bytes are a WAV file, by the four letters each starts with. */
export function isWav(bytes: Uint8Array) {
  return new TextDecoder().decode(bytes.subarray(0, RIFF_TAG.length)) === RIFF_TAG;
}

/** The clip of a WAV file this module wrote; any other kind of WAV is refused. */
export function decodeWav(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const isCanonical =
    isWav(bytes) && bytes.length >= HEADER_BYTES && view.getUint16(OFFSET.BITS, true) === BITS_PER_SAMPLE;
  if (!isCanonical) {
    throw new Error("The audio is no 16-bit WAV file");
  }

  return {
    pcm: bytes.subarray(HEADER_BYTES, HEADER_BYTES + view.getUint32(OFFSET.DATA_SIZE, true)),
    sampleRate: view.getUint32(OFFSET.SAMPLE_RATE, true),
    channels: view.getUint16(OFFSET.CHANNELS, true)
  } satisfies PcmClip;
}

/** The clip as a canonical 16-bit PCM WAV file. */
export function encodeWav({ pcm, sampleRate, channels }: PcmClip) {
  const bytes = new Uint8Array(HEADER_BYTES + pcm.length);
  const view = new DataView(bytes.buffer);
  const encoder = new TextEncoder();
  const blockAlign = frameBytes({ channels });
  bytes.set(encoder.encode(RIFF_TAG), OFFSET.RIFF);
  view.setUint32(OFFSET.FILE_SIZE, bytes.length - RIFF_PREFIX_BYTES, true);
  bytes.set(encoder.encode("WAVEfmt "), OFFSET.WAVE_AND_FORMAT);
  view.setUint32(OFFSET.FORMAT_SIZE, FORMAT_CHUNK_BYTES, true);
  view.setUint16(OFFSET.FORMAT_TAG, FORMAT_PCM, true);
  view.setUint16(OFFSET.CHANNELS, channels, true);
  view.setUint32(OFFSET.SAMPLE_RATE, sampleRate, true);
  view.setUint32(OFFSET.BYTE_RATE, sampleRate * blockAlign, true);
  view.setUint16(OFFSET.BLOCK_ALIGN, blockAlign, true);
  view.setUint16(OFFSET.BITS, BITS_PER_SAMPLE, true);
  bytes.set(encoder.encode("data"), OFFSET.DATA);
  view.setUint32(OFFSET.DATA_SIZE, pcm.length, true);
  bytes.set(pcm, HEADER_BYTES);
  return bytes;
}
