// The WebChannel that carries the speech service's messages: every request goes out in the address of one GET, and the
// responses stream back in its body (research/gemini.md in avi/reverse-engineer-edge-tts)
import { z } from "zod";

import type { GoogleApiKey } from "./api-key.ts";
import type { Bytes } from "./protobuf.ts";

const CHANNEL_URL = "https://speechs3proto2-pa.googleapis.com/s3web/prod/streaming/channel";
const SERVER_TIMEOUT_SECONDS = 600;
const REQUEST_ID_LIMIT = 100_000;
const NOOP = "noop";

const Header = {
  API_KEY: "X-Goog-Api-Key",
  SERVER_TIMEOUT: "X-Server-Timeout",
  CONTENT_TYPE: "X-WebChannel-Content-Type"
} as const;

const QueryParameter = {
  CHANNEL_VERSION: "VER",
  REQUEST_ID: "RID",
  CLIENT_VERSION: "CVER",
  HTTP_SESSION_ID: "X-HTTP-Session-Id",
  HTTP_HEADERS: "$httpHeaders",
  REQUESTS: "$req",
  SESSION_ID: "SID",
  TRY: "t"
} as const;

/** The seam tests fake: the global `fetch`, as much of it as a channel needs. */
export type OpenChannel = (request: {
  url: string;
  signal: AbortSignal;
}) => Promise<Pick<Response, "ok" | "status" | "body">>;

export function openGoogleChannel({ url, signal }: Parameters<OpenChannel>[0]) {
  return fetch(url, { signal });
}

/** The service turned the request down before saying anything. */
export class ChannelRefusal extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

/**
 * Each chunk is a list of [array id, payload]. A response's payload is one base64 string; the channel's own messages
 * carry more, or one word: close, or noop, which reads as base64 too. Those become null.
 */
const responsePayloadSchema = z
  .tuple([z.base64()])
  .refine(([data]) => data !== NOOP)
  .transform(([data]) => Uint8Array.from(Buffer.from(data, "base64")) satisfies Bytes)
  .nullable()
  .catch(null);
const chunkSchema = z
  .array(z.tuple([z.int().nonnegative(), responsePayloadSchema]))
  .transform(entries => entries.flatMap(([, payload]) => (payload === null ? [] : [payload])));

export function channelUrl({ apiKey, messages }: { apiKey: GoogleApiKey; messages: readonly Bytes[] }) {
  const headers = [
    `${Header.API_KEY}:${apiKey}`,
    `${Header.SERVER_TIMEOUT}:${SERVER_TIMEOUT_SECONDS}`,
    `${Header.CONTENT_TYPE}:application/x-protobuf`
  ];
  const requests = messages.map(
    (message, i) => `req${i}___data__=${encodeURIComponent(Buffer.from(message).toString("base64"))}`
  );
  const query = new URLSearchParams({
    [QueryParameter.CHANNEL_VERSION]: "8",
    [QueryParameter.REQUEST_ID]: String(Math.floor(Math.random() * REQUEST_ID_LIMIT)),
    [QueryParameter.CLIENT_VERSION]: "22",
    [QueryParameter.HTTP_SESSION_ID]: "gsessionid",
    [QueryParameter.HTTP_HEADERS]: headers.map(header => `${header}\r\n`).join(""),
    [QueryParameter.REQUESTS]: [`count=${messages.length}`, "ofs=0", ...requests].join("&"),
    [QueryParameter.SESSION_ID]: "null",
    [QueryParameter.TRY]: "1"
  });
  return `${CHANNEL_URL}?${query}`;
}

/** Cuts the body's run of "<length>\n<json>" into its JSON texts; the length counts UTF-16 units. */
function createChunkCutter() {
  let rest = "";
  return function* cut(text: string) {
    rest += text;
    while (true) {
      const iJson = rest.indexOf("\n") + 1;
      const iEnd = iJson + Number(rest.slice(0, iJson));
      const isChunkComplete = iJson > 0 && rest.length >= iEnd;
      if (!isChunkComplete) {
        return;
      }

      yield rest.slice(iJson, iEnd);
      rest = rest.slice(iEnd);
    }
  };
}

/**
 * Sends `messages` and listens. The server leaves the channel open after its last response, so whoever reads this
 * aborts `signal` when it has all it wanted.
 * @yields the bytes of each response, as they come
 */
export async function* exchangeMessages({
  apiKey,
  messages,
  signal,
  openChannel
}: Parameters<typeof channelUrl>[0] & {
  signal: AbortSignal;
  openChannel: OpenChannel;
}) {
  const {
    ok: isAccepted,
    status,
    body
  } = await openChannel({
    url: channelUrl({
      apiKey,
      messages
    }),
    signal
  });
  const isRefused = !isAccepted || body === null;
  if (isRefused) {
    throw new ChannelRefusal(status);
  }

  const cut = createChunkCutter();
  const decoder = new TextDecoder();
  for await (const bytes of body) {
    for (const json of cut(decoder.decode(bytes, { stream: true }))) {
      yield* chunkSchema.parse(JSON.parse(json));
    }
  }
}
