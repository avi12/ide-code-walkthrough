import { fail, ok } from "@/shared/src/brand.ts";
import type { Result } from "@/shared/src/brand.ts";
import { unescapeXml } from "./ssml.ts";
import type { SpokenWord } from "./types.ts";

export const MP3_OUTPUT_FORMAT = "audio-24khz-48kbitrate-mono-mp3";

export const FramePath = {
  SpeechConfig: "speech.config",
  Ssml: "ssml",
  AudioMetadata: "audio.metadata",
  TurnEnd: "turn.end",
  Audio: "audio"
} as const;
export type FramePath = (typeof FramePath)[keyof typeof FramePath];

const HEADER_REQUEST_ID = "X-RequestId";
const HEADER_TIMESTAMP = "X-Timestamp";
const HEADER_CONTENT_TYPE = "Content-Type";
const HEADER_PATH = "Path";
const LINE_BREAK = "\r\n";
const HEADER_SEPARATOR = ":";
const HEADER_BODY_SEPARATOR = `${LINE_BREAK}${LINE_BREAK}`;
const BINARY_HEADER_LENGTH_BYTES = 2;
const JSON_CONTENT_TYPE = "application/json; charset=utf-8";
const SSML_CONTENT_TYPE = "application/ssml+xml";
const WORD_BOUNDARY_TYPE = "WordBoundary";

export interface TextFrame {
  readonly path: FramePath | undefined;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export interface BinaryFrame {
  readonly path: FramePath | undefined;
  readonly audio: Uint8Array;
}

function toFramePath(value: string | undefined): FramePath | undefined {
  return Object.values(FramePath).find(path => path === value);
}

/** Edge sends `Date.toString()` with a stray "Z" appended, which the server accepts. */
export function frameTimestamp(now: Date): string {
  return `${now.toString()}Z`;
}

function textFrame(headers: readonly (readonly [string, string])[], body: string): string {
  const head = headers.map(([name, value]) => `${name}${HEADER_SEPARATOR}${value}${LINE_BREAK}`).join("");
  return `${head}${LINE_BREAK}${body}`;
}

/** The speech.config body Edge's config.js sends, booleans quoted as strings and all. */
export function configMessage({ timestamp, outputFormat = MP3_OUTPUT_FORMAT }: {
  timestamp: string;
  outputFormat?: string;
}): string {
  const config = {
    context: {
      synthesis: {
        audio: {
          metadataoptions: { sentenceBoundaryEnabled: "false", wordBoundaryEnabled: "true" },
          outputFormat
        }
      }
    }
  };
  return textFrame(
    [
      [HEADER_TIMESTAMP, timestamp],
      [HEADER_CONTENT_TYPE, JSON_CONTENT_TYPE],
      [HEADER_PATH, FramePath.SpeechConfig]
    ],
    JSON.stringify(config)
  );
}

export function ssmlMessage({ requestId, ssml, timestamp }: {
  requestId: string;
  ssml: string;
  timestamp: string;
}): string {
  return textFrame(
    [
      [HEADER_REQUEST_ID, requestId],
      [HEADER_CONTENT_TYPE, SSML_CONTENT_TYPE],
      [HEADER_TIMESTAMP, timestamp],
      [HEADER_PATH, FramePath.Ssml]
    ],
    ssml
  );
}

function parseHeaders(block: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const line of block.split(LINE_BREAK)) {
    const iSeparator = line.indexOf(HEADER_SEPARATOR);
    if (iSeparator > 0) {
      headers[line.slice(0, iSeparator)] = line.slice(iSeparator + 1).trim();
    }
  }
  return headers;
}

export function parseTextFrame(data: string): TextFrame {
  const iSeparator = data.indexOf(HEADER_BODY_SEPARATOR);
  const hasBody = iSeparator >= 0;
  const headers = parseHeaders(hasBody ? data.slice(0, iSeparator) : data);
  return {
    path: toFramePath(headers[HEADER_PATH]),
    headers,
    body: hasBody ? data.slice(iSeparator + HEADER_BODY_SEPARATOR.length) : ""
  };
}

/** Undefined when the frame is too short to hold the header length it claims. */
export function parseBinaryFrame(data: Uint8Array): BinaryFrame | undefined {
  const isTooShortForLength = data.byteLength < BINARY_HEADER_LENGTH_BYTES;
  if (isTooShortForLength) {
    return undefined;
  }
  const headerLength = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint16(0);
  const audioStart = BINARY_HEADER_LENGTH_BYTES + headerLength;
  const isTooShortForHeader = data.byteLength < audioStart;
  if (isTooShortForHeader) {
    return undefined;
  }
  const header = new TextDecoder().decode(data.subarray(BINARY_HEADER_LENGTH_BYTES, audioStart));
  return { path: toFramePath(parseHeaders(header)[HEADER_PATH]), audio: data.subarray(audioStart) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toSpokenWord(entry: unknown): SpokenWord | undefined {
  if (!isRecord(entry) || entry["Type"] !== WORD_BOUNDARY_TYPE) {
    return undefined;
  }
  const data = entry["Data"];
  if (!isRecord(data)) {
    return undefined;
  }
  const offset = data["Offset"];
  const duration = data["Duration"];
  const text = data["text"];
  const word = isRecord(text) ? text["Text"] : undefined;
  const isWellFormed = typeof offset === "number" && typeof duration === "number" && typeof word === "string";
  return isWellFormed ? { offsetTicks: offset, durationTicks: duration, text: unescapeXml(word) } : undefined;
}

/** The WordBoundary entries of an audio.metadata body; every other metadata type is dropped. */
export function parseWordMetadata(body: string): Result<readonly SpokenWord[]> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Unreadable audio metadata");
  }
  const metadata = isRecord(parsed) ? parsed["Metadata"] : undefined;
  if (!Array.isArray(metadata)) {
    return fail("Audio metadata without a Metadata array");
  }
  return ok(metadata.map(toSpokenWord).filter((word): word is SpokenWord => word !== undefined));
}
