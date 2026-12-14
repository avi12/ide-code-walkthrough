// A WAV file around a clip: the one container every operating system's own player opens.
import { type PcmClip } from "./pcm-clip.ts";

const HEADER_BYTES = 44;
const FORMAT_CHUNK_BYTES = 16;
const FORMAT_PCM = 1;
const BITS_PER_SAMPLE = 16;
const BYTES_PER_SAMPLE = BITS_PER_SAMPLE / 8;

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

function writeText({ view, offset, text }: { view: DataView; offset: number; text: string }) {
  for (const [index, character] of [...text].entries()) {
    view.setUint8(offset + index, character.charCodeAt(0));
  }
}

/** The clip as a canonical 16-bit PCM WAV file. */
export function encodeWav({ pcm, sampleRate, channels }: PcmClip) {
  const bytes = new Uint8Array(HEADER_BYTES + pcm.length);
  const view = new DataView(bytes.buffer);
  const blockAlign = channels * BYTES_PER_SAMPLE;
  writeText({
    view,
    offset: OFFSET.RIFF,
    text: "RIFF"
  });
  view.setUint32(OFFSET.FILE_SIZE, bytes.length - RIFF_PREFIX_BYTES, true);
  writeText({
    view,
    offset: OFFSET.WAVE_AND_FORMAT,
    text: "WAVEfmt "
  });
  view.setUint32(OFFSET.FORMAT_SIZE, FORMAT_CHUNK_BYTES, true);
  view.setUint16(OFFSET.FORMAT_TAG, FORMAT_PCM, true);
  view.setUint16(OFFSET.CHANNELS, channels, true);
  view.setUint32(OFFSET.SAMPLE_RATE, sampleRate, true);
  view.setUint32(OFFSET.BYTE_RATE, sampleRate * blockAlign, true);
  view.setUint16(OFFSET.BLOCK_ALIGN, blockAlign, true);
  view.setUint16(OFFSET.BITS, BITS_PER_SAMPLE, true);
  writeText({
    view,
    offset: OFFSET.DATA,
    text: "data"
  });
  view.setUint32(OFFSET.DATA_SIZE, pcm.length, true);
  bytes.set(pcm, HEADER_BYTES);
  return bytes;
}
